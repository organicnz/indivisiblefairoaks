// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { IceCrawlStore } from '@/lib/ice-crawl-store';
import {
  countExhaustedIceCrawlDiscoveries,
  countReviewableIceCrawlDiscoveries,
  listIceCrawlDiscoveries,
  recordIceCrawlDiscoveryAttempt,
  reviewIceCrawlDiscovery,
  rotateIceCrawlDiscovery,
} from '@/lib/ice-crawl-store';

/**
 * The queue and review filters are the half of the exhausted state that lives
 * outside SQL. Revert one `.in` to `.eq('status', 'pending')` and every other
 * test still passes while exhausted rows vanish from the queue or become
 * impossible to approve — the exact "un-retryable and un-reportable" shape this
 * change exists to prevent. So each one is asserted for the values it passes.
 */
type Call = { method: string; args: unknown[] };

function fakeStore(result: { data?: unknown; count?: number | null } = {}) {
  const calls: Call[] = [];
  const respond = () => ({
    data: result.data ?? [],
    count: result.count ?? 0,
    error: null,
  });
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_target, prop: string) {
      if (prop === 'then') {
        return (resolve: (value: unknown) => void) => resolve(respond());
      }
      if (prop === 'maybeSingle') return async () => ({ data: result.data ?? null, error: null });
      return (...args: unknown[]) => {
        calls.push({ method: prop, args });
        return proxy;
      };
    },
  };
  const proxy: Record<string, unknown> = new Proxy({}, handler);
  const store = { from: () => proxy } as unknown as IceCrawlStore;
  return { store, calls };
}

function statusFilter(calls: Call[]) {
  return calls.find((call) => call.method === 'in' && call.args[0] === 'status')?.args[1];
}

describe('discovery queue and review filters', () => {
  it('lists exhausted rows in the review queue by default', async () => {
    const { store, calls } = fakeStore();

    await listIceCrawlDiscoveries(store, ['pending', 'exhausted']);

    expect(statusFilter(calls)).toEqual(['pending', 'exhausted']);
    expect(calls.some((call) => call.method === 'eq' && call.args[0] === 'status')).toBe(false);
  });

  it('counts only rows actually in the exhausted state', async () => {
    // A typo here reports zero dead candidates and nothing else notices.
    const { store, calls } = fakeStore({ count: 23 });

    await expect(countExhaustedIceCrawlDiscoveries(store)).resolves.toBe(23);

    expect(calls.find((call) => call.method === 'eq' && call.args[0] === 'status')?.args[1]).toBe(
      'exhausted'
    );
  });

  it('counts both statuses a human can still act on', async () => {
    const { store, calls } = fakeStore({ count: 3 });

    await expect(countReviewableIceCrawlDiscoveries(store)).resolves.toBe(3);

    expect(statusFilter(calls)).toEqual(['pending', 'exhausted']);
  });

  it('lets a human decide an exhausted row', async () => {
    const { store, calls } = fakeStore({ data: { id: 'row-1', status: 'approved' } });

    await reviewIceCrawlDiscovery(store, 'row-1', {
      status: 'approved',
      reviewed_at: '2026-12-05T00:00:00.000Z',
      review_note: null,
    });

    expect(statusFilter(calls)).toEqual(['pending', 'exhausted']);
  });

  it('rotates a candidate without spending an attempt', async () => {
    const { store, calls } = fakeStore();

    await rotateIceCrawlDiscovery(store, 'row-1', 'auto retry: AI screen unavailable (HTTP 429)');

    const update = calls.find((call) => call.method === 'update');
    expect(update?.args[0]).toMatchObject({ reviewed_at: null });
    expect(update?.args[0]).not.toHaveProperty('attempt_count');
    expect(update?.args[0]).toHaveProperty('last_attempt_at');
  });

  it('reports a row the function did not touch as terminal, never retryable', async () => {
    // No pending row means somebody already decided it: calling it `retry`
    // would claim a candidate is selectable when no queue will take it.
    const rpc = vi.fn().mockResolvedValue({ data: [], error: null });
    const store = { rpc } as unknown as IceCrawlStore;

    await expect(
      recordIceCrawlDiscoveryAttempt(store, 'row-1', 'auto retry: HTTP 503')
    ).resolves.toEqual({ outcome: 'exhausted', attemptCount: 0 });
  });
});
