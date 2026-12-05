// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
  batchCooldownFrom,
  cooldownActive,
  describeProviderCooldowns,
  nextProviderCooldown,
  type ProviderCooldown,
  parseRetryAfterSeconds,
  providerCooldownMs,
  providerThrottleKind,
} from '../../../supabase/functions/_shared/ice-provider-cooldown';

const NOW = Date.parse('2026-12-05T17:00:00.000Z');

describe('parseRetryAfterSeconds', () => {
  it('reads delta-seconds', () => {
    expect(parseRetryAfterSeconds('120')).toBe(120);
    expect(parseRetryAfterSeconds(' 0 ')).toBe(0);
  });

  it('reads an HTTP date', () => {
    const at = new Date(Date.now() + 90_000).toUTCString();
    const seconds = parseRetryAfterSeconds(at);
    expect(seconds).not.toBeNull();
    expect(seconds).toBeGreaterThanOrEqual(80);
    expect(seconds).toBeLessThanOrEqual(100);
  });

  it('returns null for a missing or unreadable header', () => {
    expect(parseRetryAfterSeconds(null)).toBeNull();
    expect(parseRetryAfterSeconds('')).toBeNull();
    expect(parseRetryAfterSeconds('soon')).toBeNull();
  });
});

describe('providerThrottleKind', () => {
  it('calls a spent quota a quota, not request pacing', () => {
    expect(providerThrottleKind(429, '{"error":{"code":"insufficient_quota"}}')).toBe('quota');
    expect(providerThrottleKind(429, 'You exceeded your current quota')).toBe('quota');
    expect(providerThrottleKind(402, 'payment required')).toBe('quota');
  });

  it('classifies the live account-level refusals as quota', () => {
    // Observed from Z.AI on 2026-12-05: 429 for an empty balance, not pacing.
    expect(
      providerThrottleKind(
        429,
        '{"error":{"code":"1113","message":"Insufficient balance or no resource package. Please recharge."}}'
      )
    ).toBe('quota');
    // Observed from Groq on the same run: a per-day token cap.
    expect(
      providerThrottleKind(
        429,
        'Rate limit reached for model `openai/gpt-oss-120b` on tokens per day (TPD): Limit 200000, Used 198784'
      )
    ).toBe('quota');
  });

  it('keeps a plain 429 as request pacing', () => {
    expect(
      providerThrottleKind(429, '{"error":{"message":"Rate limit reached for requests"}}')
    ).toBe('rate-limit');
    expect(providerThrottleKind(429, '')).toBe('rate-limit');
  });
});

describe('providerCooldownMs', () => {
  it('starts with the floor, then backs off exponentially from five minutes', () => {
    expect(providerCooldownMs({ failures: 1 })).toBe(30_000);
    expect(providerCooldownMs({ failures: 2 })).toBe(5 * 60_000);
    expect(providerCooldownMs({ failures: 3 })).toBe(10 * 60_000);
    expect(providerCooldownMs({ failures: 5 })).toBe(40 * 60_000);
  });

  it('caps the wait at six hours, whatever the failure count', () => {
    expect(providerCooldownMs({ failures: 100 })).toBe(6 * 60 * 60_000);
  });

  it('honours Retry-After above the backoff and never below the floor', () => {
    expect(providerCooldownMs({ failures: 1, retryAfterSeconds: 900 })).toBe(15 * 60_000);
    expect(providerCooldownMs({ failures: 1, retryAfterSeconds: 1 })).toBe(30_000);
    expect(providerCooldownMs({ failures: 3, retryAfterSeconds: 60 })).toBe(10 * 60_000);
  });

  it('starts a quota cooldown at thirty minutes', () => {
    expect(providerCooldownMs({ failures: 1, kind: 'quota' })).toBe(30 * 60_000);
  });
});

describe('nextProviderCooldown', () => {
  it('increments the consecutive count and names the refusal', () => {
    const previous: ProviderCooldown = {
      provider: 'primary',
      failures: 2,
      kind: 'rate-limit',
      reason: 'provider-429 rate-limit',
      until: new Date(NOW - 1_000).toISOString(),
    };
    const next = nextProviderCooldown({
      provider: 'primary',
      previous,
      throttle: {
        status: 429,
        retryAfterSeconds: null,
        body: 'Rate limit reached   for requests',
      },
      now: NOW,
    });

    expect(next.failures).toBe(3);
    expect(next.kind).toBe('rate-limit');
    expect(Date.parse(next.until) - NOW).toBe(10 * 60_000);
    expect(next.reason).toBe('provider-429 rate-limit: Rate limit reached for requests');
  });

  it('records a quota refusal as a quota and applies its longer floor', () => {
    const next = nextProviderCooldown({
      provider: 'fallback',
      throttle: {
        status: 429,
        retryAfterSeconds: null,
        body: '{"error":{"type":"insufficient_quota"}}',
      },
      now: NOW,
    });

    expect(next.kind).toBe('quota');
    expect(Date.parse(next.until) - NOW).toBe(30 * 60_000);
  });
});

describe('cooldownActive', () => {
  const row = (until: string): ProviderCooldown => ({
    provider: 'all',
    failures: 1,
    kind: 'rate-limit',
    reason: 'provider-429',
    until,
  });

  it('is active only while the timestamp is in the future', () => {
    expect(cooldownActive(row(new Date(NOW + 1).toISOString()), NOW)).toBe(true);
    expect(cooldownActive(row(new Date(NOW).toISOString()), NOW)).toBe(false);
    expect(cooldownActive(row(new Date(NOW - 1).toISOString()), NOW)).toBe(false);
  });

  it('treats an unreadable timestamp as no cooldown rather than a permanent one', () => {
    expect(cooldownActive(row('not-a-date'), NOW)).toBe(false);
    expect(cooldownActive(undefined, NOW)).toBe(false);
  });
});

describe('batchCooldownFrom', () => {
  const at = (
    milliseconds: number,
    provider: string,
    kind: 'rate-limit' | 'quota'
  ): ProviderCooldown => ({
    provider,
    failures: provider === 'primary' ? 4 : 1,
    kind,
    reason: `${provider} refusal`,
    until: new Date(NOW + milliseconds).toISOString(),
  });

  it('opens the batch at the earliest recovery, not the slowest provider', () => {
    // The live shape: a six-hour quota block on the primary and a five-minute
    // rate window on the fallback. Waiting for the primary idled a healthy
    // fallback for the whole block.
    const gate = batchCooldownFrom(
      [at(6 * 60 * 60_000, 'primary', 'quota'), at(5 * 60_000, 'fallback', 'rate-limit')],
      NOW
    );

    expect(gate?.until).toBe(new Date(NOW + 5 * 60_000).toISOString());
    // One exhausted account still makes the batch a quota to the watchdog.
    expect(gate?.kind).toBe('quota');
    expect(gate?.failures).toBe(4);
  });

  it('names the providers and kinds but not their raw bodies', () => {
    const gate = batchCooldownFrom(
      [at(60_000, 'primary', 'quota'), at(120_000, 'fallback', 'rate-limit')],
      NOW
    );

    expect(gate?.reason).toContain('primary quota until');
    expect(gate?.reason).toContain('fallback rate-limit until');
  });

  it('is absent when no provider is cooling', () => {
    expect(batchCooldownFrom([{ ...at(-1, 'primary', 'rate-limit') }], NOW)).toBeNull();
    expect(batchCooldownFrom([], NOW)).toBeNull();
  });
});

describe('describeProviderCooldowns', () => {
  it('names each active provider with its expiry and reason', () => {
    expect(
      describeProviderCooldowns(
        [
          {
            provider: 'primary',
            failures: 2,
            kind: 'rate-limit',
            reason: 'provider-429 rate-limit',
            until: new Date(NOW + 60_000).toISOString(),
          },
          {
            provider: 'fallback',
            failures: 1,
            kind: 'rate-limit',
            reason: 'provider-429 rate-limit',
            until: new Date(NOW - 60_000).toISOString(),
          },
        ],
        NOW
      )
    ).toBe(`primary until ${new Date(NOW + 60_000).toISOString()} (provider-429 rate-limit)`);
  });

  it('is empty when nothing is cooling', () => {
    expect(describeProviderCooldowns([], NOW)).toBe('');
  });
});
