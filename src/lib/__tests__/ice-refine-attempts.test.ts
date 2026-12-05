// @vitest-environment node

import { describe, expect, it } from 'vitest';
import type { ProviderCooldown } from '../../../supabase/functions/_shared/ice-provider-cooldown';
import {
  type RefineProvider,
  runProviderChain,
} from '../../../supabase/functions/_shared/ice-refine-attempts';

const NOW = Date.parse('2026-12-05T17:00:00.000Z');

const providers: RefineProvider[] = [
  {
    name: 'primary',
    key: 'primary-key',
    endpoint: 'https://primary.test/chat',
    model: 'primary-model',
    zai: true,
  },
  {
    name: 'fallback',
    key: 'fallback-key',
    endpoint: 'https://fallback.test/chat',
    model: 'fallback-model',
    zai: false,
  },
];

const parse = (raw: string) => {
  try {
    return JSON.parse(raw) as { ok: boolean };
  } catch {
    return null;
  }
};

function answered(content = '{"ok":true}') {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });
}

function refused(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers });
}

function cooldown(provider: string, until: number): ProviderCooldown {
  return {
    provider,
    failures: 1,
    kind: 'rate-limit',
    reason: 'provider-429 rate-limit',
    until: new Date(until).toISOString(),
  };
}

describe('runProviderChain cooldown gate', () => {
  it('issues no provider call at all while every provider is cooling', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return answered();
    };

    const result = await runProviderChain({
      messages: [],
      parse,
      providers,
      cooldowns: [cooldown('primary', NOW + 60_000), cooldown('fallback', NOW + 60_000)],
      now: NOW,
      fetchImpl,
    });

    expect(calls).toBe(0);
    expect(result.value).toBeNull();
    expect(result.throttled).toBe(true);
    expect(result.attempts).toEqual([
      `primary: cooling down until ${new Date(NOW + 60_000).toISOString()}`,
      `fallback: cooling down until ${new Date(NOW + 60_000).toISOString()}`,
    ]);
  });

  it('skips only the cooling provider and lets the other answer', async () => {
    const urls: string[] = [];
    const fetchImpl = async (url: string) => {
      urls.push(String(url));
      return answered();
    };

    const result = await runProviderChain({
      messages: [],
      parse,
      providers,
      cooldowns: [cooldown('primary', NOW + 60_000)],
      now: NOW,
      fetchImpl,
    });

    expect(urls).toEqual(['https://fallback.test/chat']);
    expect(result.value).toEqual({ ok: true });
    expect(result.throttled).toBe(false);
    expect(result.attempts[0]).toContain('primary: cooling down until');
  });

  it('calls the provider again once the cooldown has expired', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      return answered();
    };

    const result = await runProviderChain({
      messages: [],
      parse,
      providers,
      cooldowns: [cooldown('primary', NOW - 1_000), cooldown('fallback', NOW - 1_000)],
      now: NOW,
      fetchImpl,
    });

    expect(calls).toBe(1);
    expect(result.value).toEqual({ ok: true });
    expect(result.throttled).toBe(false);
  });
});

describe('runProviderChain refusals', () => {
  it('records a 429 with its Retry-After and falls back', async () => {
    const recorded: Array<{ kind: string; until: string }> = [];
    const fetchImpl = async (url: string) =>
      String(url).includes('primary')
        ? refused(
            429,
            { error: { message: 'Rate limit reached for requests' } },
            { 'retry-after': '120' }
          )
        : answered();

    const result = await runProviderChain({
      messages: [],
      parse,
      providers,
      cooldowns: [],
      now: NOW,
      fetchImpl,
      onThrottle: async (_provider, throttle, next) => {
        expect(throttle.retryAfterSeconds).toBe(120);
        recorded.push({ kind: next.kind, until: next.until });
      },
    });

    expect(result.value).toEqual({ ok: true });
    expect(result.throttled).toBe(false);
    expect(recorded).toHaveLength(1);
    expect(recorded[0].kind).toBe('rate-limit');
    expect(Date.parse(recorded[0].until) - NOW).toBe(120_000);
    expect(result.attempts[0]).toContain('primary: provider-429');
    expect(result.attempts[0]).toContain('retry 120s');
  });

  it('marks the whole chain throttled when both providers refuse', async () => {
    const fetchImpl = async () => refused(429, { error: { message: 'Rate limit reached' } });

    const result = await runProviderChain({
      messages: [],
      parse,
      providers,
      cooldowns: [],
      now: NOW,
      fetchImpl,
    });

    expect(result.value).toBeNull();
    expect(result.throttled).toBe(true);
    expect(result.attempts).toHaveLength(2);
  });

  it('escalates past an expired cooldown instead of resetting the wait', async () => {
    const recorded: Array<{ failures: number; seconds: number }> = [];
    const fetchImpl = async () => refused(429, { error: { message: 'Rate limit reached' } });

    await runProviderChain({
      messages: [],
      parse,
      providers: [providers[0]],
      // Expired, but it is still the record of the first refusal.
      cooldowns: [{ ...cooldown('primary', NOW - 1_000), failures: 1 }],
      now: NOW,
      fetchImpl,
      onThrottle: (_provider, _throttle, next) => {
        recorded.push({
          failures: next.failures,
          seconds: Math.round((Date.parse(next.until) - NOW) / 1_000),
        });
      },
    });

    expect(recorded).toEqual([{ failures: 2, seconds: 5 * 60 }]);
  });

  it('records a spent quota as a quota cooldown', async () => {
    const kinds: string[] = [];
    const fetchImpl = async () =>
      refused(429, {
        error: { type: 'insufficient_quota', message: 'You exceeded your current quota' },
      });

    await runProviderChain({
      messages: [],
      parse,
      providers: [providers[0]],
      cooldowns: [],
      now: NOW,
      fetchImpl,
      onThrottle: (_provider, _throttle, next) => {
        kinds.push(next.kind);
      },
    });

    expect(kinds).toEqual(['quota']);
  });

  it('does not treat a 500 as a throttle', async () => {
    let checked = 0;
    const fetchImpl = async () => {
      checked += 1;
      return refused(500, { error: 'boom' });
    };

    const result = await runProviderChain({
      messages: [],
      parse,
      providers: [providers[0]],
      cooldowns: [],
      now: NOW,
      fetchImpl,
    });

    expect(checked).toBe(1);
    expect(result.throttled).toBe(false);
    expect(result.attempts).toEqual(['primary: provider-500']);
  });

  it('clears a provider cooldown when it answers again', async () => {
    const cleared: string[] = [];
    const fetchImpl = async () => answered();

    const result = await runProviderChain({
      messages: [],
      parse,
      providers: [providers[0]],
      cooldowns: [cooldown('primary', NOW - 1)],
      now: NOW,
      fetchImpl,
      onSuccess: (provider) => {
        cleared.push(provider.name);
      },
    });

    expect(result.value).toEqual({ ok: true });
    expect(cleared).toEqual(['primary']);
  });
});
