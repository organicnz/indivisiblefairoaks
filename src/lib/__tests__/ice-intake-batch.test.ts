// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
  drainIntake,
  type IntakeBatchOutcome,
  isProviderThrottleReason,
  summarizeIntake,
} from '../../../supabase/functions/_shared/ice-intake-batch';

const NOW = Date.parse('2026-12-05T17:00:00.000Z');
const items = Array.from({ length: 9 }, (_, index) => ({ id: `candidate-${index}` }));

function throttleOutage(id: string): IntakeBatchOutcome {
  return {
    id,
    status: 'retry',
    reason: 'AI screen unavailable (HTTP 502: primary: provider-429, fallback: provider-429).',
    aiUnavailable: true,
  };
}

describe('isProviderThrottleReason', () => {
  it('recognises a throttle and nothing else', () => {
    expect(isProviderThrottleReason('primary: provider-429')).toBe(true);
    expect(isProviderThrottleReason('primary: provider-402 quota')).toBe(true);
    expect(isProviderThrottleReason('primary: cooling down until 17:30')).toBe(true);
    expect(isProviderThrottleReason('AI providers are rate-limited')).toBe(true);
    expect(isProviderThrottleReason('primary: provider-500')).toBe(false);
    expect(isProviderThrottleReason('primary: empty-provider-response')).toBe(false);
    expect(isProviderThrottleReason('page fetch timed out')).toBe(false);
  });
});

describe('drainIntake throttle gate', () => {
  it('does not touch a single candidate while the batch is cooling', async () => {
    let processed = 0;
    const result = await drainIntake(items, {
      concurrency: 3,
      deadline: NOW + 60_000,
      cooling: true,
      coolingReason: 'AI providers are rate-limited until 17:30; candidate kept',
      now: () => NOW,
      process: async (item) => {
        processed += 1;
        return { id: item.id, status: 'rejected', reason: 'should not run' };
      },
    });

    expect(processed).toBe(0);
    expect(result.attempted).toBe(0);
    expect(result.outcomes).toHaveLength(items.length);
    expect(result.outcomes.every((outcome) => outcome.status === 'deferred')).toBe(true);
    expect(result.outcomes.every((outcome) => outcome.throttled === true)).toBe(true);
    expect(summarizeIntake(result.outcomes, { throttled: true }).status).toBe('deferred');
  });

  it('stops after the first throttled candidate and keeps the rest queued', async () => {
    const processed: string[] = [];
    const result = await drainIntake(items, {
      concurrency: 1,
      deadline: NOW + 60_000,
      now: () => NOW,
      process: async (item) => {
        processed.push(item.id);
        return throttleOutage(item.id);
      },
    });

    expect(processed).toEqual(['candidate-0']);
    expect(result.attempted).toBe(1);
    expect(result.throttled).toBe(true);
    // Every candidate is accounted for exactly once; none was dropped.
    expect(result.outcomes.map((outcome) => outcome.id)).toEqual(items.map((item) => item.id));
    expect(result.outcomes.slice(1).every((outcome) => outcome.status === 'deferred')).toBe(true);

    const summary = summarizeIntake(result.outcomes);
    expect(summary.status).toBe('deferred');
    expect(summary.fatal).toBeNull();
    expect(summary.processed).toBe(1);
    expect(summary.deferred).toBe(8);
    expect(summary.throttleDeferred).toBe(8);
    expect(summary.exhausted).toBe(0);
    expect(summary.reports).toBe(0);
  });

  it('does not lose a candidate when the deadline defers it without a throttle', async () => {
    let processed = 0;
    const result = await drainIntake(items, {
      concurrency: 2,
      deadline: NOW, // already past the 6s margin
      now: () => NOW,
      process: async (item) => {
        processed += 1;
        return { id: item.id, status: 'rejected', reason: 'unreachable' };
      },
    });

    expect(processed).toBe(0);
    expect(result.outcomes).toHaveLength(items.length);
    expect(result.throttled).toBe(false);
    expect(summarizeIntake(result.outcomes).status).toBe('ok');
  });

  it('resumes processing once the cooldown is over', async () => {
    const result = await drainIntake(items.slice(0, 2), {
      concurrency: 1,
      deadline: NOW + 60_000,
      cooling: false,
      now: () => NOW,
      process: async (item) => ({
        id: item.id,
        status: 'report',
        reason: 'AI-screened attributed summary admitted',
      }),
    });

    expect(result.attempted).toBe(2);
    expect(result.throttled).toBe(false);
    const summary = summarizeIntake(result.outcomes);
    expect(summary.status).toBe('ok');
    expect(summary.reports).toBe(2);
    expect(summary.deferred).toBe(0);
  });
});

describe('summarizeIntake classification', () => {
  it('still fails a batch whose every attempt is a non-throttle outage', () => {
    const outcomes = items.map((item) => ({
      id: item.id,
      status: 'retry',
      reason: 'AI screen unavailable (HTTP 502: primary: provider-500).',
      aiUnavailable: true,
    }));

    const summary = summarizeIntake(outcomes);
    expect(summary.status).toBe('failed');
    expect(summary.fatal).toBe('AI screen unavailable for every attempted candidate');
  });

  it('reports a partly throttled batch as degraded, not failed', () => {
    const outcomes: IntakeBatchOutcome[] = [
      { id: 'a', status: 'rejected', reason: 'no ICE enforcement content' },
      throttleOutage('b'),
      { id: 'c', status: 'deferred', reason: 'kept', throttled: true },
    ];

    const summary = summarizeIntake(outcomes);
    expect(summary.status).toBe('degraded');
    expect(summary.fatal).toBeNull();
    expect(summary.rejected).toBe(1);
    expect(summary.deferred).toBe(1);
  });

  it('is ok, not deferred, when the gate is closed but the batch is empty', () => {
    const summary = summarizeIntake([], { throttled: true, throttleReason: 'cooling' });

    expect(summary.status).toBe('ok');
    expect(summary.processed).toBe(0);
    expect(summary.deferred).toBe(0);
  });

  it('carries the cooldown reason into the summary', () => {
    const summary = summarizeIntake(
      [{ id: 'a', status: 'deferred', reason: 'kept', throttled: true }],
      { throttled: true, throttleReason: 'AI providers are rate-limited until 18:00' }
    );

    expect(summary.status).toBe('deferred');
    expect(summary.throttleReason).toBe('AI providers are rate-limited until 18:00');
  });
});
