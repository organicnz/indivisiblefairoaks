// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  ICE_DISCOVERY_MAX_REQUEUES,
  ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS,
} from '@/lib/ice-crawl-types';
import { runIceWatchdog } from '@/lib/ice-watchdog-run';

/**
 * Behavioral coverage for the application-side watchdog pass.
 *
 * The pass is the one that keeps `/api/health`'s heartbeat fresh on pg_cron,
 * so the tests assert the whole contract at the wire: the requeue runs first,
 * overdue exhaustion raises the alert while routine cooldown does not, a stale
 * schedule raises and reports, and the heartbeat is written only after the
 * alert plan applied. The fake server returns the same shapes the views do;
 * the real SQL function is exercised separately by the migration test and the
 * production requeue.
 */
const NOW = Date.parse('2026-12-09T12:00:00Z');
const MINUTE = 60_000;

type Call = { url: string; init: RequestInit };

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function crawlRow(overrides: Record<string, unknown> = {}) {
  return {
    last_source_crawl_at: new Date(NOW - 5 * MINUTE).toISOString(),
    last_source_crawl_status: 'ok',
    last_source_crawl_reports: 3,
    last_source_crawl_attempt_at: new Date(NOW - 5 * MINUTE).toISOString(),
    last_discovery_at: new Date(NOW - 10 * MINUTE).toISOString(),
    last_scan_at: new Date(NOW - 10 * MINUTE).toISOString(),
    active_alerts: [],
    active_alert_count: 0,
    checked_at: new Date(NOW).toISOString(),
    ...overrides,
  };
}

function harness(
  options: {
    requeueError?: boolean;
    requeued?: number;
    skipped?: number;
    crawl?: Record<string, unknown>[] | null;
    scan?: Record<string, unknown>[];
    overdue?: number | null;
  } = {}
) {
  const calls: Call[] = [];
  const fetchImpl = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });

    if (url.includes('/rpc/requeue_exhausted_ice_crawl_discoveries')) {
      return options.requeueError
        ? new Response('requeue unavailable', { status: 404 })
        : jsonResponse([{ requeued: options.requeued ?? 0, skipped: options.skipped ?? 0 }]);
    }
    if (url.includes('/ice_crawl_health')) {
      return options.crawl === null
        ? new Response('view unavailable', { status: 500 })
        : jsonResponse(options.crawl ?? [crawlRow()]);
    }
    if (url.includes('/ice_scan_health')) {
      return jsonResponse(options.scan ?? [{ provider_cooldowns: [], deferred_runs_24h: 0 }]);
    }
    if (url.includes('/ice_crawl_discoveries')) {
      if (options.overdue === null) return new Response('count unavailable', { status: 500 });
      return new Response(null, {
        status: 200,
        headers: { 'content-range': `0-0/${options.overdue ?? 0}` },
      });
    }
    if (url.includes('/ice_operational_alerts') || url.includes('/ice_watchdog_state')) {
      return new Response(null, { status: 204 });
    }
    throw new Error(`unexpected fetch ${url}`);
  }) as typeof fetch;

  return { calls, fetchImpl };
}

async function run(
  options: Parameters<typeof harness>[0] = {}
): Promise<{ result: Awaited<ReturnType<typeof runIceWatchdog>>; calls: Call[] }> {
  const { calls, fetchImpl } = harness(options);
  const result = await runIceWatchdog({
    supabaseUrl: 'https://project.supabase.co',
    serviceKey: 'service-key',
    fetchImpl,
    now: () => NOW,
  });
  return { result, calls };
}

function bodyOf(call: Call | undefined): Record<string, unknown> {
  if (!call?.init.body) return {};
  return JSON.parse(String(call.init.body)) as Record<string, unknown>;
}

describe('runIceWatchdog', () => {
  it('requeues first, resolves the exhausted alert, and advances the heartbeat', async () => {
    const { result, calls } = await run({ requeued: 25, overdue: 0 });

    const requeue = calls.find((call) =>
      call.url.includes('/rpc/requeue_exhausted_ice_crawl_discoveries')
    );
    expect(requeue?.init.method).toBe('POST');
    expect(bodyOf(requeue)).toMatchObject({
      p_limit: 100,
      p_cooldown: `${ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS} hours`,
      p_max_requeues: ICE_DISCOVERY_MAX_REQUEUES,
    });

    // A zero overdue count is observed, so the open warning is retired.
    const resolved = calls.find(
      (call) =>
        call.url.includes('fingerprint=eq.ice-discoveries-exhausted') &&
        call.url.includes('resolved_at=is.null')
    );
    expect(resolved?.init.method).toBe('PATCH');
    expect(bodyOf(resolved)).toHaveProperty('resolved_at');

    const heartbeat = calls.find((call) => call.url.includes('/ice_watchdog_state'));
    expect(heartbeat?.init.method).toBe('POST');
    expect(bodyOf(heartbeat)).toEqual({ id: 'watchdog', last_run_at: new Date(NOW).toISOString() });

    expect(result.ok).toBe(true);
    expect(result.heartbeatWritten).toBe(true);
    expect(result.requeue).toEqual({ requeued: 25, skipped: 0 });
    expect(result.overdueExhausted).toBe(0);
    expect(result.crawlStatus).toBe('ok');
    expect(result.alerts.resolved).toContain('ice-discoveries-exhausted');
    // A successful requeue is an observation that can retire the failure alert.
    expect(result.alerts.resolved).toContain('ice-requeue-failed');
  });

  it('raises the stale-schedule alerts and fails the pass without suppressing the heartbeat', async () => {
    const stale = new Date(NOW - 3 * 60 * MINUTE).toISOString();
    const { result, calls } = await run({
      crawl: [
        crawlRow({
          last_source_crawl_at: stale,
          last_source_crawl_attempt_at: stale,
          last_source_crawl_status: 'degraded',
        }),
      ],
    });

    const raised = calls
      .filter((call) => call.init.method === 'POST' && call.url.includes('/ice_operational_alerts'))
      .map((call) => bodyOf(call).fingerprint);
    expect(raised).toContain('stale-source-crawl');
    // The attempt is stale too, so the dispatch condition is its own alert.
    expect(raised).toContain('crawl-dispatch-failed');

    expect(result.ok).toBe(false);
    expect(result.crawlStatus).toBe('stale');
    expect(result.failures.join(' ')).toMatch(/scheduled crawl is stale/);
    // The heartbeat reports the verifier ran; it is not a clean bill of health.
    expect(result.heartbeatWritten).toBe(true);
  });

  it('keeps the exhausted alert open when the requeue fails and rows are overdue', async () => {
    const { result, calls } = await run({ requeueError: true, overdue: 25 });

    expect(result.requeue).toBeNull();
    expect(result.failures.join(' ')).toMatch(/discovery requeue failed/);
    expect(result.overdueExhausted).toBe(25);

    const raised = calls
      .filter((call) => call.init.method === 'POST' && call.url.includes('/ice_operational_alerts'))
      .map((call) => bodyOf(call).fingerprint);
    expect(raised).toContain('ice-discoveries-exhausted');

    // A row that is overdue must not be retired by the same run.
    const resolved = calls.find(
      (call) =>
        call.url.includes('fingerprint=eq.ice-discoveries-exhausted') &&
        call.url.includes('resolved_at=is.null')
    );
    expect(resolved).toBeUndefined();
    expect(result.ok).toBe(false);
  });

  it('raises a durable requeue-failed alert even when no row is overdue', async () => {
    // The count is evidence of a failed requeue only when there is something
    // to count. A failed RPC with nothing overdue is still a broken lifecycle;
    // the attempt itself has to leave a durable mark.
    const { result, calls } = await run({ requeueError: true, overdue: 0 });

    expect(result.ok).toBe(false);
    expect(result.requeue).toBeNull();
    expect(result.overdueExhausted).toBe(0);

    const alerts = calls
      .filter((call) => call.init.method === 'POST' && call.url.includes('/ice_operational_alerts'))
      .map((call) => bodyOf(call));
    const alert = alerts.find((row) => row.fingerprint === 'ice-requeue-failed');
    expect(alert).toBeDefined();
    expect(alert?.severity).toBe('critical');
    expect(String(alert?.message)).toMatch(/requeue unavailable/);

    // A failed attempt must not be retired by the same run.
    const resolved = calls.find(
      (call) =>
        call.url.includes('fingerprint=eq.ice-requeue-failed') &&
        call.url.includes('resolved_at=is.null')
    );
    expect(resolved).toBeUndefined();
  });

  it('does not warn on rows that are still inside their cooldown window', async () => {
    const { result } = await run({ overdue: 0 });

    expect(result.alerts.raised).not.toContain('ice-discoveries-exhausted');
    expect(result.alerts.resolved).toContain('ice-discoveries-exhausted');
    expect(result.ok).toBe(true);
  });

  it('reports a provider-only quota as an owner action and leaves that alert to GitHub', async () => {
    const { result, calls } = await run({
      scan: [
        {
          provider_throttled_until: null,
          provider_throttle_kind: null,
          provider_throttle_reason: null,
          deferred_runs_24h: 4,
          provider_cooldowns: [
            {
              provider: 'primary',
              kind: 'quota',
              failures: 2,
              until: new Date(NOW + 60 * MINUTE).toISOString(),
              reason: 'provider-429 quota: insufficient balance',
            },
          ],
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.ownerActions).toHaveLength(1);
    expect(result.ownerActions[0]).toContain('Owner action: recharge');
    // Two writers for one owner channel add nothing; the app pass must not
    // raise the quota row the workflow owns.
    expect(
      calls.some(
        (call) =>
          call.init.method === 'POST' && bodyOf(call).fingerprint === 'provider-quota-blocked'
      )
    ).toBe(false);
  });

  it('fails closed when the crawl view is unavailable and retires nothing it did not read', async () => {
    const { result } = await run({ crawl: null, overdue: 0 });

    expect(result.ok).toBe(false);
    expect(result.crawlStatus).toBe('unknown');
    expect(result.failures.join(' ')).toMatch(/crawl health read failed/);
    // The exhausted count and the requeue were both observed, so those alerts
    // may still be retired; the stale-schedule alerts are not observed and
    // must stay open.
    expect(result.alerts.resolved.sort()).toEqual([
      'ice-discoveries-exhausted',
      'ice-requeue-failed',
    ]);
    expect(result.alerts.raised).toEqual([]);
  });
});
