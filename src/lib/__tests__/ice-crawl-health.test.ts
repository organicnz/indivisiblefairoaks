// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  activeProviderCooling,
  applyOperationalAlertPlan,
  buildExhaustedDiscoveryAlert,
  buildStaleCrawlAlerts,
  crawlDispatchMissing,
  describeIceScanFailure,
  evaluateIceCrawlHealth,
  evaluateWatchdogHeartbeat,
  type IceCrawlHealthRow,
  type IceCrawlTickSourceResult,
  PROVIDER_QUOTA_ALERT_FINGERPRINT,
  planOperationalAlerts,
  providerThrottleAlert,
  recordWatchdogHeartbeat,
  STALE_ALERT_FINGERPRINTS,
  sanitizeProviderDetail,
  stalePipelineOwnerAction,
  summarizeIceCrawlTick,
  WATCHDOG_STALE_AFTER_MINUTES,
  watchdogExitCode,
  writeWatchdogHeartbeat,
} from '@/lib/ice-crawl-health';
import {
  type IceCrawlStore,
  recordIceCrawlFailure,
  recordIceCrawlTick,
} from '@/lib/ice-crawl-store';
import type { IceCrawlSummary } from '@/lib/ice-crawl-types';

const NOW = Date.parse('2026-11-26T12:00:00Z');

function summary(overrides: Partial<IceCrawlSummary> = {}): IceCrawlSummary {
  return {
    status: 'ok',
    pagesFetched: 1,
    reportsFound: 0,
    discovered: 0,
    skipped: 0,
    errors: [],
    note: '',
    ...overrides,
  };
}

function healthRow(overrides: Partial<IceCrawlHealthRow> = {}): IceCrawlHealthRow {
  return {
    last_source_crawl_at: '2026-11-26T11:50:00Z',
    last_source_crawl_status: 'ok',
    last_source_crawl_reports: 4,
    last_source_crawl_attempt_at: '2026-11-26T11:50:00Z',
    last_discovery_at: '2026-11-26T11:45:00Z',
    last_scan_at: '2026-11-26T11:45:00Z',
    active_alerts: [],
    active_alert_count: 0,
    checked_at: '2026-11-26T12:00:00Z',
    ...overrides,
  };
}

function fakeStore() {
  const ticks: Array<Record<string, unknown>> = [];
  const updates: Array<{ patch: Record<string, unknown>; fingerprints: string[] }> = [];

  const store = {
    from(table: string) {
      if (table === 'ice_crawl_ticks') {
        return {
          insert: async (row: Record<string, unknown>) => {
            ticks.push(row);
            return { error: null };
          },
        };
      }
      if (table === 'ice_operational_alerts') {
        return {
          update: (patch: Record<string, unknown>) => ({
            in: (_column: string, fingerprints: string[]) => ({
              is: async () => {
                updates.push({ patch, fingerprints });
                return { error: null };
              },
            }),
          }),
        };
      }
      throw new Error(`unexpected table ${table}`);
    },
  } as unknown as IceCrawlStore;

  return { store, ticks, updates };
}

describe('summarizeIceCrawlTick', () => {
  it('records an all-ok rotation with summed reports', () => {
    const results: IceCrawlTickSourceResult[] = [
      { source: 'Alpha', summary: summary({ reportsFound: 4 }) },
      { source: 'Beta', summary: summary({ reportsFound: 3 }) },
    ];

    expect(summarizeIceCrawlTick(results)).toEqual({
      status: 'ok',
      sources: 2,
      reports: 7,
      errors: [],
    });
  });

  it('degrades when any source errors or is partial', () => {
    const results: IceCrawlTickSourceResult[] = [
      { source: 'Alpha', summary: summary({ reportsFound: 2 }) },
      {
        source: 'Beta',
        summary: summary({ status: 'partial', reportsFound: 1, errors: ['feed timeout'] }),
      },
      { source: 'Gamma', summary: { error: 'connection reset' } },
    ];

    const tick = summarizeIceCrawlTick(results);
    expect(tick.status).toBe('degraded');
    expect(tick.reports).toBe(3);
    expect(tick.errors).toEqual(['Beta: feed timeout', 'Gamma: connection reset']);
  });

  it('fails when every source errored', () => {
    const results: IceCrawlTickSourceResult[] = [
      { source: 'Alpha', summary: { error: 'blocked' } },
      { source: 'Beta', summary: summary({ status: 'error', errors: ['http 503'] }) },
    ];

    expect(summarizeIceCrawlTick(results).status).toBe('failed');
  });

  it('treats a blocked source as degraded', () => {
    const results: IceCrawlTickSourceResult[] = [
      { source: 'Alpha', summary: summary({ status: 'blocked', note: 'robots.txt' }) },
      { source: 'Beta', summary: summary() },
    ];

    const tick = summarizeIceCrawlTick(results);
    expect(tick.status).toBe('degraded');
    expect(tick.errors).toEqual(['Alpha: robots.txt']);
  });

  it('names the source and reason for a partial tick with no page error', () => {
    const results: IceCrawlTickSourceResult[] = [
      {
        source: 'DOJ national press releases',
        summary: summary({
          status: 'partial',
          skipped: 6,
          note: 'Time budget reached; 6 URL(s) queued for the next tick.',
        }),
      },
      { source: 'DHS newsroom', summary: summary() },
    ];

    const tick = summarizeIceCrawlTick(results);
    expect(tick.status).toBe('degraded');
    expect(tick.errors).toEqual([
      'DOJ national press releases: partial crawl; Time budget reached; 6 URL(s) queued for the next tick.',
    ]);
  });

  it('skips an empty rotation and bounds recorded errors', () => {
    expect(summarizeIceCrawlTick([])).toEqual({
      status: 'skipped',
      sources: 0,
      reports: 0,
      errors: [],
    });

    const results: IceCrawlTickSourceResult[] = Array.from({ length: 25 }, (_, index) => ({
      source: `Source ${index}`,
      summary: { error: 'x'.repeat(400) },
    }));
    const tick = summarizeIceCrawlTick(results);
    expect(tick.errors).toHaveLength(20);
    expect(tick.errors[0].length).toBeLessThanOrEqual(300);
  });
});

describe('activeProviderCooling', () => {
  it('drops the synthetic gate and expired rows', () => {
    const now = Date.now();
    const future = new Date(now + 60_000).toISOString();
    const past = new Date(now - 1).toISOString();

    expect(
      activeProviderCooling(
        [
          { provider: 'all', kind: 'quota', until: future, failures: 2 },
          { provider: 'primary', kind: 'quota', until: future, failures: 2, reason: 'body' },
          { provider: 'fallback', kind: 'rate-limit', until: past, failures: 1 },
          { provider: 42 },
        ],
        now
      )
    ).toEqual([{ provider: 'primary', kind: 'quota', until: future, failures: 2 }]);
  });

  it('treats a missing or unreadable list as empty', () => {
    expect(activeProviderCooling(null)).toEqual([]);
    expect(activeProviderCooling(undefined)).toEqual([]);
  });
});

describe('providerThrottleAlert', () => {
  const until = new Date(Date.now() + 10 * 60_000).toISOString();
  const quota = {
    provider: 'primary',
    kind: 'quota',
    failures: 1,
    until,
    reason:
      'provider-429 quota: {"error":{"code":"1113","message":"Insufficient balance or no resource package. Please recharge."}}',
  };
  const rate = (failures: number) => ({
    provider: 'fallback',
    kind: 'rate-limit',
    failures,
    until,
    reason: 'provider-429 rate-limit: Rate limit reached for org_01jac55q1ve71b132nyec5t0gg',
  });

  it('fails on a spent quota and gives the owner action', () => {
    const alert = providerThrottleAlert({
      providers: [quota],
      throttledUntil: until,
      kind: 'quota',
    });

    expect(alert.level).toBe('failure');
    expect(alert.message).toContain('recharge the provider account');
    expect(alert.message).toContain('Insufficient balance');
  });

  it('warns on a brief rate window', () => {
    const alert = providerThrottleAlert({
      providers: [rate(1)],
      throttledUntil: until,
      kind: 'rate-limit',
    });

    expect(alert.level).toBe('warning');
    expect(alert.message).toContain('no action needed');
  });

  it('fails after three consecutive refusals', () => {
    const alert = providerThrottleAlert({
      providers: [rate(3)],
      throttledUntil: until,
      kind: 'rate-limit',
    });

    expect(alert.level).toBe('failure');
    expect(alert.message).toContain('three consecutive refusals');
  });

  it('never fails install-only', () => {
    const alert = providerThrottleAlert({
      providers: [quota],
      throttledUntil: until,
      kind: 'quota',
      installOnly: true,
    });

    expect(alert.level).toBe('warning');
  });

  it('is silent when neither the gate nor a provider is cooling', () => {
    expect(providerThrottleAlert({ providers: [], throttledUntil: null }).level).toBe('none');
    expect(
      providerThrottleAlert({
        providers: [{ ...quota, until: new Date(Date.now() - 1_000).toISOString() }],
        throttledUntil: until,
        now: Date.now() + 11 * 60_000,
      }).level
    ).toBe('none');
  });

  it('maps gate-closed quota, provider-only quota, and no cooldown to failure, owner action, and none', () => {
    expect(
      providerThrottleAlert({ providers: [quota], throttledUntil: until, kind: 'quota' }).level
    ).toBe('failure');
    expect(providerThrottleAlert({ providers: [quota], throttledUntil: null }).level).toBe(
      'owner-action'
    );
    expect(providerThrottleAlert({ providers: [], throttledUntil: null }).level).toBe('none');
  });

  it('is an owner action, never a failure, when one provider is blocked but another serves', () => {
    const alert = providerThrottleAlert({
      providers: [quota],
      throttledUntil: null,
      kind: null,
      deferredRuns24h: 7,
    });

    expect(alert.level).toBe('owner-action');
    expect(alert.message).toContain('another serves');
    expect(alert.message).toContain('The intake is not deferred');
    expect(alert.message).toContain('Owner action: recharge the provider account');
    expect(alert.message).toContain('7 deferred run(s)');
  });

  it('keeps a provider-only rate window a warning', () => {
    const alert = providerThrottleAlert({ providers: [rate(1)], throttledUntil: null });

    expect(alert.level).toBe('warning');
    expect(alert.message).toContain('No action needed');
  });

  it('never turns a provider-only quota into an owner action for install-only', () => {
    const alert = providerThrottleAlert({
      providers: [quota],
      throttledUntil: null,
      installOnly: true,
    });

    expect(alert.level).toBe('warning');
  });

  it('drops the provider organization id from the detail', () => {
    const alert = providerThrottleAlert({
      providers: [rate(1)],
      throttledUntil: until,
      kind: 'rate-limit',
    });

    expect(alert.message).not.toContain('org_01jac55q1ve71b132nyec5t0gg');
    expect(alert.message).toContain('org_…');
    expect(sanitizeProviderDetail('a@b.co org_abc')).toBe('…@… org_…');
  });
});

describe('evaluateIceCrawlHealth provider throttle', () => {
  const base = {
    last_source_crawl_at: new Date(Date.now() - 60_000).toISOString(),
    last_source_crawl_status: 'ok',
    last_source_crawl_reports: 0,
    last_source_crawl_attempt_at: new Date(Date.now() - 60_000).toISOString(),
    last_discovery_at: new Date(Date.now() - 60_000).toISOString(),
    last_scan_at: new Date(Date.now() - 60_000).toISOString(),
    active_alerts: [],
    active_alert_count: 0,
    checked_at: new Date().toISOString(),
  };

  it('reports an active provider cooldown with its kind and reason', () => {
    const evaluation = evaluateIceCrawlHealth({
      ...base,
      provider_throttled_until: new Date(Date.now() + 60_000).toISOString(),
      provider_throttle_kind: 'quota',
      provider_throttle_reason: 'provider-429 quota: insufficient balance',
    });

    expect(evaluation.providers.throttledUntil).not.toBeNull();
    expect(evaluation.providers.kind).toBe('quota');
    expect(evaluation.providers.reason).toContain('insufficient balance');
    // Fresh scheduler, deferred screen: degraded, not stale and not ok.
    expect(evaluation.status).toBe('degraded');
  });

  it('does not report an expired cooldown', () => {
    const evaluation = evaluateIceCrawlHealth({
      ...base,
      provider_throttled_until: new Date(Date.now() - 60_000).toISOString(),
      provider_throttle_kind: 'quota',
      provider_throttle_reason: 'expired',
    });

    expect(evaluation.providers).toEqual({ throttledUntil: null, kind: null, reason: null });
  });
});

describe('evaluateIceCrawlHealth', () => {
  it('reports both schedules fresh and the newest successful tick', () => {
    const health = evaluateIceCrawlHealth(healthRow(), NOW);

    expect(health.status).toBe('ok');
    expect(health.lastSuccessfulTickAt).toBe('2026-11-26T11:50:00Z');
    expect(health.sourceCrawl.stale).toBe(false);
    expect(health.sourceCrawl.ageMinutes).toBe(10);
    expect(health.discovery.stale).toBe(false);
    expect(health.discovery.ageMinutes).toBe(15);
  });

  it('marks a stale source crawl without marking discovery stale', () => {
    const health = evaluateIceCrawlHealth(
      healthRow({ last_source_crawl_at: '2026-11-26T10:00:00Z' }),
      NOW
    );

    expect(health.status).toBe('stale');
    expect(health.sourceCrawl.stale).toBe(true);
    expect(health.discovery.stale).toBe(false);
    expect(health.sourceCrawl.lastStatus).toBe('ok');
  });

  it('treats a schedule that never succeeded as stale, while a missing view is unknown', () => {
    const never = evaluateIceCrawlHealth(healthRow({ last_source_crawl_at: null }), NOW);
    expect(never.status).toBe('stale');
    expect(never.sourceCrawl.stale).toBe(true);
    expect(never.lastSuccessfulTickAt).toBe('2026-11-26T11:45:00Z');

    const unknown = evaluateIceCrawlHealth(null, NOW);
    expect(unknown.status).toBe('unknown');
    expect(unknown.sourceCrawl.stale).toBe(false);
    expect(unknown.discovery.stale).toBe(false);
  });

  it('honors custom windows', () => {
    const row = healthRow({ last_source_crawl_at: '2026-11-26T10:50:00Z' });

    expect(evaluateIceCrawlHealth(row, NOW).sourceCrawl.stale).toBe(true);
    expect(evaluateIceCrawlHealth(row, NOW, { sourceCrawlMinutes: 90 }).sourceCrawl.stale).toBe(
      false
    );
  });
});

describe('buildStaleCrawlAlerts', () => {
  it('builds one clear alert per stale schedule', () => {
    const health = evaluateIceCrawlHealth(
      healthRow({
        last_source_crawl_at: '2026-11-26T09:00:00Z',
        last_source_crawl_attempt_at: '2026-11-26T09:00:00Z',
        last_discovery_at: '2026-11-26T08:00:00Z',
      }),
      NOW
    );
    const alerts = buildStaleCrawlAlerts(health);

    expect(alerts.map((alert) => alert.fingerprint)).toEqual([
      'stale-source-crawl',
      'crawl-dispatch-failed',
      'stale-discovery',
    ]);
    expect(alerts[0].severity).toBe('critical');
    expect(alerts[0].message).toContain('limit 45m');
    expect(alerts[0].message).toContain('2026-11-26T09:00:00Z');
    expect(alerts[1].severity).toBe('critical');
    expect(alerts[1].message).toContain('has not reached the crawler');
    expect(alerts[1].message).toContain('pg_cron may still report the enqueue as succeeded');
    expect(alerts[1].details.attemptAgeMinutes).toBe(180);
    expect(alerts[2].severity).toBe('warning');
    expect(alerts[2].message).toContain('limit 60m');
  });

  it('does not blame dispatch when a recent tick proves the route was reached', () => {
    const health = evaluateIceCrawlHealth(
      healthRow({
        last_source_crawl_at: '2026-11-26T09:00:00Z',
        last_source_crawl_attempt_at: '2026-11-26T11:55:00Z',
      }),
      NOW
    );
    const alerts = buildStaleCrawlAlerts(health);

    expect(alerts.map((alert) => alert.fingerprint)).toEqual(['stale-source-crawl']);
    expect(alerts[0].message).toContain('last status');
  });

  it('returns no alerts when both schedules are fresh or the view is unknown', () => {
    expect(buildStaleCrawlAlerts(evaluateIceCrawlHealth(healthRow(), NOW))).toEqual([]);
    expect(buildStaleCrawlAlerts(evaluateIceCrawlHealth(null, NOW))).toEqual([]);
  });
});

describe('crawlDispatchMissing', () => {
  it('is true only when no attempt landed inside the window', () => {
    const reached = evaluateIceCrawlHealth(
      healthRow({ last_source_crawl_attempt_at: '2026-11-26T11:55:00Z' }),
      NOW
    ).sourceCrawl;
    expect(crawlDispatchMissing(reached)).toBe(false);

    const stale = evaluateIceCrawlHealth(
      healthRow({ last_source_crawl_attempt_at: '2026-11-26T09:00:00Z' }),
      NOW
    ).sourceCrawl;
    expect(crawlDispatchMissing(stale)).toBe(true);

    const never = evaluateIceCrawlHealth(
      healthRow({ last_source_crawl_attempt_at: null }),
      NOW
    ).sourceCrawl;
    expect(crawlDispatchMissing(never)).toBe(true);
  });
});

describe('stalePipelineOwnerAction', () => {
  it('blames the deployment when the scheduled call never reached the app', () => {
    // The 2026-11-28 shape: pg_cron reports succeeded, nothing records a tick,
    // and the host was not serving the request.
    const health = evaluateIceCrawlHealth(
      healthRow({
        last_source_crawl_at: '2026-11-26T06:30:00Z',
        last_source_crawl_attempt_at: '2026-11-26T06:30:00Z',
        last_source_crawl_status: 'degraded',
      }),
      NOW
    );
    const actions = stalePipelineOwnerAction(health).join('\n');

    expect(actions).toMatch(/has not reached the app/);
    expect(actions).toMatch(/down tunnel/);
    expect(actions).toMatch(/docs\/ops\/self-hosted-backend\.md/);
    expect(actions).toMatch(/pg_cron reports the enqueue as succeeded/);
  });

  it('points at the crawler when the route is being reached and failing', () => {
    const health = evaluateIceCrawlHealth(
      healthRow({
        last_source_crawl_at: '2026-11-26T09:00:00Z',
        last_source_crawl_attempt_at: '2026-11-26T11:55:00Z',
        last_source_crawl_status: 'degraded',
      }),
      NOW
    );
    const actions = stalePipelineOwnerAction(health).join('\n');

    expect(actions).toMatch(/reaching the app/);
    expect(actions).toMatch(/ice_crawl_ticks/);
    expect(actions).not.toMatch(/DEPLOYMENT_DISABLED/);
  });

  it('names the discovery job and stays silent when healthy or unknown', () => {
    const staleDiscovery = evaluateIceCrawlHealth(
      healthRow({ last_discovery_at: '2026-11-26T08:00:00Z' }),
      NOW
    );
    expect(stalePipelineOwnerAction(staleDiscovery).join('\n')).toMatch(/ice-scan-discover/);

    expect(stalePipelineOwnerAction(evaluateIceCrawlHealth(healthRow(), NOW))).toEqual([]);
    expect(stalePipelineOwnerAction(evaluateIceCrawlHealth(null, NOW))).toEqual([]);
  });
});

describe('recordIceCrawlTick', () => {
  it('writes the tick and reopens/resolves the source-crawl alert', async () => {
    const { store, ticks, updates } = fakeStore();

    await recordIceCrawlTick(
      store,
      [
        { source: 'Alpha', summary: summary({ reportsFound: 4 }) },
        { source: 'Beta', summary: summary({ reportsFound: 2 }) },
      ],
      1_000,
      61_000
    );

    expect(ticks).toEqual([
      {
        status: 'ok',
        started_at: new Date(1_000).toISOString(),
        finished_at: new Date(61_000).toISOString(),
        duration_ms: 60_000,
        sources: 2,
        reports: 6,
        errors: [],
      },
    ]);
    expect(updates).toHaveLength(1);
    expect(updates[0].fingerprints).toEqual(['stale-source-crawl', 'crawl-dispatch-failed']);
    expect(typeof updates[0].patch.resolved_at).toBe('string');
  });

  it('resolves only the dispatch alert when the tick reached the route but failed', async () => {
    const { store, ticks, updates } = fakeStore();

    await recordIceCrawlTick(store, [{ source: 'Alpha', summary: { error: 'blocked' } }], 0, 10);

    expect(ticks[0].status).toBe('failed');
    expect(updates).toHaveLength(1);
    expect(updates[0].fingerprints).toEqual(['crawl-dispatch-failed']);
  });

  it('records a route-level failure so a 503 is visible as a failed attempt', async () => {
    const { store, ticks, updates } = fakeStore();

    await recordIceCrawlFailure(store, 'crawl sources failed: connection reset', 0, 10);

    expect(ticks).toEqual([
      {
        status: 'failed',
        started_at: new Date(0).toISOString(),
        finished_at: new Date(10).toISOString(),
        duration_ms: 10,
        sources: 0,
        reports: 0,
        errors: ['crawl sources failed: connection reset'],
      },
    ]);
    expect(updates).toHaveLength(1);
    expect(updates[0].fingerprints).toEqual(['crawl-dispatch-failed']);
  });
});

describe('describeIceScanFailure', () => {
  // The body the scanner actually returned on 2026-12-05 for a refused run:
  // discovery succeeded, intake rotated every candidate, and the run was
  // failed because the model provider was down for the whole batch. The old
  // watchdog kept only the first 300 characters, which reached into a provider
  // cooldown warning and stopped before `errors`.
  const wholeBatchOutage = JSON.stringify({
    ok: false,
    mode: 'both',
    limit: 6,
    startedAt: '2026-12-05T02:02:55.297Z',
    discovery: {
      found: 89,
      queued: 0,
      providers: ['bing-news', 'site-search', 'rss', 'mastodon'],
      fallbacks: [
        {
          feed: 'immigrant-defense-project',
          label: 'Immigrant Defense Project',
          reason: 'Immigrant Defense Project RSS: backing off for 15 minutes',
        },
      ],
      errors: [],
    },
    intake: {
      processed: 6,
      reports: 0,
      images: 0,
      remaining: 39,
      fatal: 'AI screen unavailable for every attempted candidate',
      errors: [],
      outcomes: [],
    },
    errors: ['AI screen unavailable for every attempted candidate'],
  });

  it('names the reason the refused run gives instead of a severed body', () => {
    const { message, retryable } = describeIceScanFailure(500, wholeBatchOutage);

    expect(message).toContain('HTTP 500');
    expect(message).toContain('AI screen unavailable for every attempted candidate');
    // The least relevant field in the response must not be what survives.
    expect(message).not.toContain('bing-news');
    expect(retryable).toBe(false);
  });

  it('does not repeat a reason the body states twice', () => {
    const { message } = describeIceScanFailure(500, wholeBatchOutage);

    expect(message.match(/AI screen unavailable/g)).toHaveLength(1);
  });

  it('keeps a phase-level error alongside the top-level one', () => {
    const body = JSON.stringify({
      ok: false,
      errors: ['scan failed'],
      discovery: { errors: ['discovery insert: invalid input syntax for type json'] },
      intake: { errors: ['pending discovery read failed: timeout'] },
    });

    const { message } = describeIceScanFailure(500, body);

    expect(message).toContain('scan failed');
    expect(message).toContain('discovery insert: invalid input syntax for type json');
    expect(message).toContain('pending discovery read failed: timeout');
  });

  it('treats a gateway error page as retryable and still reports what arrived', () => {
    const { message, retryable } = describeIceScanFailure(
      502,
      '<html><body><h1>502 Bad gateway</h1></body></html>'
    );

    expect(retryable).toBe(true);
    expect(message).toContain('HTTP 502');
    expect(message).toContain('502 Bad gateway');
  });

  it('retries an empty response, which never reached the function', () => {
    const { message, retryable } = describeIceScanFailure(503, '');

    expect(retryable).toBe(true);
    expect(message).toBe('ice-scan trigger failed: HTTP 503');
  });

  it('bounds a body with many long reasons and counts the rest', () => {
    const body = JSON.stringify({
      ok: false,
      errors: Array.from({ length: 10 }, (_, index) => `reason ${index}: ${'x'.repeat(500)}`),
    });

    const { message } = describeIceScanFailure(500, body);

    expect(message).toContain('(+6 more)');
    expect(message.length).toBeLessThan(1_000);
  });

  it('keeps the whole-batch cause when generic errors would fill the budget', () => {
    const body = JSON.stringify({
      ok: false,
      errors: ['e1', 'e2', 'e3', 'e4', 'e5'],
      intake: { fatal: 'THE REAL CAUSE' },
    });

    const { message } = describeIceScanFailure(500, body);

    expect(message).toContain('THE REAL CAUSE');
    expect(message).toContain('(+2 more)');
  });

  it('counts reasons that only differ past the display cut', () => {
    const base = 'y'.repeat(300);
    const body = JSON.stringify({
      ok: false,
      errors: Array.from({ length: 6 }, (_, index) => `${base} tail ${index}`),
    });

    const { message } = describeIceScanFailure(500, body);

    // Six distinct reasons, not one shared prefix.
    expect(message).toContain('(+2 more)');
    expect(message).toContain('…');
  });

  it('carries the provider detail a per-candidate outcome recorded', () => {
    const body = JSON.stringify({
      ok: false,
      errors: ['AI screen unavailable for every attempted candidate'],
      intake: {
        fatal: 'AI screen unavailable for every attempted candidate',
        outcomes: [
          { status: 'retry', reason: 'AI screen unavailable (HTTP 502: primary: provider-429).' },
          { status: 'retry', reason: 'AI screen unavailable (HTTP 502: primary: provider-429).' },
        ],
      },
    });

    const { message } = describeIceScanFailure(500, body);

    expect(message).toContain('provider-429');
    expect(message.match(/provider-429/g)).toHaveLength(1);
  });

  it('does not quote a body that already parsed as an answer', () => {
    const { message } = describeIceScanFailure(500, JSON.stringify({ ok: true }));

    expect(message).toBe('ice-scan trigger failed: HTTP 500');
  });

  it('marks a truncated fallback so a cut message does not look complete', () => {
    const { message } = describeIceScanFailure(502, 'z'.repeat(400));

    expect(message.endsWith('…')).toBe(true);
  });

  it('does not retry a scan-shaped body whose ok is not a boolean', () => {
    const refused = JSON.stringify({ ok: 'false', errors: ['refused'] });

    expect(describeIceScanFailure(500, refused).retryable).toBe(false);
    // A gateway's own JSON error is still a gateway error.
    expect(describeIceScanFailure(502, JSON.stringify({ error: 'Bad gateway' })).retryable).toBe(
      true
    );
  });
});

describe('exhausted discovery alert', () => {
  it('raises one fingerprint-stable warning with the count on it', () => {
    const alert = buildExhaustedDiscoveryAlert(23);

    expect(alert).toEqual({
      fingerprint: 'ice-discoveries-exhausted',
      kind: 'ice-discoveries-exhausted',
      severity: 'warning',
      message: expect.stringContaining('23'),
      details: { count: 23 },
    });
    // Same fingerprint every run, so the row is refreshed in place rather than
    // multiplied; a hard failure would block deploys for the backlog's lifetime,
    // so the severity is what keeps it visible without gating everything else.
    expect(buildExhaustedDiscoveryAlert(24)?.fingerprint).toBe(alert?.fingerprint);
    expect(alert?.severity).toBe('warning');
  });

  it('records nothing when every candidate is still retryable', () => {
    expect(buildExhaustedDiscoveryAlert(0)).toBeNull();
    expect(buildExhaustedDiscoveryAlert(null)).toBeNull();
  });
});

describe('operational alert plan', () => {
  const healthy = evaluateIceCrawlHealth(healthRow(), NOW);

  it('records a provider-only quota as a durable owner action and retires it when observed clear', () => {
    const ownerAction = providerThrottleAlert({
      providers: [
        {
          provider: 'primary',
          kind: 'quota',
          failures: 1,
          until: new Date(NOW + 10 * 60_000).toISOString(),
          reason: 'provider-429 quota: insufficient balance',
        },
      ],
      throttledUntil: null,
      now: NOW,
    });
    expect(ownerAction.level).toBe('owner-action');

    const raised = planOperationalAlerts(healthy, 0, { alert: ownerAction, observed: true });
    const row = raised.raise.find(
      (alert) => alert.fingerprint === PROVIDER_QUOTA_ALERT_FINGERPRINT
    );
    expect(row?.severity).toBe('critical');
    // One wording, shared with the printed line: the durable row is not a copy.
    expect(row?.message).toBe(ownerAction.message);
    // Repeated runs refresh the same fingerprint rather than appending rows.
    expect(
      planOperationalAlerts(healthy, 0, { alert: ownerAction, observed: true }).raise.filter(
        (alert) => alert.fingerprint === PROVIDER_QUOTA_ALERT_FINGERPRINT
      )
    ).toHaveLength(1);

    const clear = planOperationalAlerts(healthy, 0, {
      alert: { level: 'none', message: '' },
      observed: true,
    });
    expect(clear.resolve).toContain(PROVIDER_QUOTA_ALERT_FINGERPRINT);

    // A failed cooldown read is not "clear": the row stays open.
    const unread = planOperationalAlerts(healthy, 0, { alert: ownerAction, observed: false });
    expect(unread.resolve).not.toContain(PROVIDER_QUOTA_ALERT_FINGERPRINT);
  });

  it('maps failures, owner actions, and health to 1, 2, and 0', () => {
    expect(watchdogExitCode(0, 0)).toBe(0);
    expect(watchdogExitCode(1, 0)).toBe(1);
    expect(watchdogExitCode(0, 1)).toBe(2);
    // A real outage owns the exit code; the owner-action issue is secondary.
    expect(watchdogExitCode(1, 1)).toBe(1);
  });

  it('raises the exhausted alert while candidates are exhausted', () => {
    const plan = planOperationalAlerts(healthy, 23);

    expect(plan.raise.map((alert) => alert.fingerprint)).toContain('ice-discoveries-exhausted');
    expect(plan.resolve).not.toContain('ice-discoveries-exhausted');
  });

  it('retires it on the next run that observes zero exhausted candidates', () => {
    // The lifecycle in one place: >0 raises, 0 retires. The script applies
    // `resolve` as a PATCH on open rows (`resolved_at=is.null`), so this is the
    // alert closing rather than a second, parallel mechanism.
    expect(planOperationalAlerts(healthy, 23).raise).toHaveLength(1);
    const settled = planOperationalAlerts(healthy, 0);
    expect(settled.raise).toEqual([]);
    // A healthy evaluation retires every fingerprint it owns, so the exhausted
    // one is retired along with the stale-schedule alerts rather than by a
    // separate path.
    expect(settled.resolve).toContain('ice-discoveries-exhausted');
  });

  it('does not retire an open alert when the count could not be read', () => {
    // "Could not look" is not "cleared": a failed count has to leave the row
    // open, or the alert disappears during the outage that opened it.
    const plan = planOperationalAlerts(healthy, null);

    expect(plan.raise).toEqual([]);
    expect(plan.resolve).not.toContain('ice-discoveries-exhausted');
  });

  it('still raises the exhausted alert when crawl health is unreadable', () => {
    const plan = planOperationalAlerts(null, 3);

    expect(plan.raise.map((alert) => alert.fingerprint)).toEqual(['ice-discoveries-exhausted']);
    // And it may not retire the stale-schedule alerts it never checked.
    expect(plan.resolve).toEqual([]);
  });

  it('retires only what it could evaluate when crawl health is unreadable', () => {
    expect(planOperationalAlerts(null, 0).resolve).toEqual(['ice-discoveries-exhausted']);
  });
});

describe('alert plan symmetry', () => {
  it('can retire every fingerprint it can raise', () => {
    // The guard against a condition that opens an alert nobody can ever close:
    // enumerate what a fully-stale, exhausted run raises, then assert a clean
    // run resolves exactly that set. A new alert added without a retirement
    // path fails here.
    const stale = evaluateIceCrawlHealth(
      healthRow({
        last_source_crawl_at: '2026-11-20T00:00:00Z',
        last_source_crawl_attempt_at: '2026-11-20T00:00:00Z',
        last_discovery_at: '2026-11-20T00:00:00Z',
        last_scan_at: '2026-11-20T00:00:00Z',
      }),
      NOW
    );
    // The provider-quota alert is part of the same lifecycle: an owner-action
    // run raises it, and a run that observes no owner action retires it. The
    // symmetry guard covers it too, so a new alert cannot escape retirement by
    // being added outside the stale-schedule list.
    const ownerAction = providerThrottleAlert({
      providers: [
        {
          provider: 'primary',
          kind: 'quota',
          failures: 1,
          until: new Date(NOW + 60_000).toISOString(),
        },
      ],
      throttledUntil: null,
      now: NOW,
    });
    const raised = planOperationalAlerts(
      stale,
      4,
      { alert: ownerAction, observed: true },
      { failed: true, detail: 'rpc unavailable' }
    )
      .raise.map((alert) => alert.fingerprint)
      .sort();
    const retired = planOperationalAlerts(
      evaluateIceCrawlHealth(healthRow(), NOW),
      0,
      {
        alert: { level: 'none', message: '' },
        observed: true,
      },
      { failed: false, detail: '' }
    )
      .resolve.slice()
      .sort();

    expect(raised.length).toBeGreaterThan(1);
    expect(retired).toEqual(raised);
  });
});

describe('alert lifecycle through the writer', () => {
  type Write = {
    path: string;
    init: { method: string; headers: Record<string, string>; body: string };
  };

  function recorder() {
    const writes: Write[] = [];
    const write = async (path: string, init: Write['init']) => {
      writes.push({ path, init });
    };
    return { writes, write };
  }

  it('raises with an insert plus refresh and closes the same row with a PATCH', async () => {
    // The whole lifecycle at the wire: >0 inserts the fingerprint and then
    // refreshes it, 0 patches the open row closed. The watchdog passes its own
    // `rest` helper as the writer, so this asserts the requests that run in
    // production rather than a parallel implementation.
    const healthy = evaluateIceCrawlHealth(healthRow(), NOW);
    const { writes, write } = recorder();

    await applyOperationalAlertPlan(
      planOperationalAlerts(healthy, 23),
      write,
      '2026-12-05T00:00:00Z'
    );
    const opened = writes.find(
      (entry) =>
        entry.init.method === 'POST' &&
        JSON.parse(entry.init.body).fingerprint === 'ice-discoveries-exhausted'
    );
    expect(opened?.path).toContain('on_conflict=fingerprint');
    // The insert may not overwrite an existing first sighting: a conflict is
    // ignored, and the following PATCH is what refreshes the row.
    expect(opened?.init.headers.Prefer).toContain('ignore-duplicates');
    expect(JSON.parse(opened?.init.body ?? '{}')).toMatchObject({
      resolved_at: null,
      first_seen_at: '2026-12-05T00:00:00Z',
      last_seen_at: '2026-12-05T00:00:00Z',
    });

    const refreshed = writes.find(
      (entry) =>
        entry.init.method === 'PATCH' &&
        entry.path.includes('fingerprint=eq.ice-discoveries-exhausted')
    );
    expect(refreshed?.path).not.toContain('resolved_at=is.null');
    expect(JSON.parse(refreshed?.init.body ?? '{}')).toMatchObject({
      resolved_at: null,
      last_seen_at: '2026-12-05T00:00:00Z',
    });
    expect(JSON.parse(refreshed?.init.body ?? '{}')).not.toHaveProperty('first_seen_at');

    writes.length = 0;
    await applyOperationalAlertPlan(
      planOperationalAlerts(healthy, 0),
      write,
      '2026-12-05T00:20:00Z'
    );
    const closed = writes.find(
      (entry) =>
        entry.init.method === 'PATCH' &&
        entry.path.includes('fingerprint=eq.ice-discoveries-exhausted')
    );
    expect(closed?.path).toContain('resolved_at=is.null');
    expect(JSON.parse(closed?.init.body ?? '{}')).toEqual({
      resolved_at: '2026-12-05T00:20:00Z',
    });
    // Nothing was re-raised once the backlog cleared.
    expect(writes.some((entry) => entry.init.method === 'POST')).toBe(false);
  });

  it('issues no exhausted write when the count could not be read', async () => {
    const healthy = evaluateIceCrawlHealth(healthRow(), NOW);
    const { writes, write } = recorder();

    await applyOperationalAlertPlan(
      planOperationalAlerts(healthy, null),
      write,
      '2026-12-05T00:00:00Z'
    );

    expect(writes.some((entry) => entry.path.includes('ice-discoveries-exhausted'))).toBe(false);
  });
});

describe('watchdog heartbeat', () => {
  const iso = (offsetMs: number) => new Date(NOW + offsetMs).toISOString();

  it('reports a fresh run as not stale and carries the threshold', () => {
    expect(evaluateWatchdogHeartbeat({ last_run_at: iso(-10 * 60_000) }, NOW)).toEqual({
      lastRunAt: iso(-10 * 60_000),
      stale: false,
      staleAfterMinutes: WATCHDOG_STALE_AFTER_MINUTES,
    });
    expect(WATCHDOG_STALE_AFTER_MINUTES).toBe(45);
  });

  it('flips stale exactly after the window', () => {
    expect(evaluateWatchdogHeartbeat({ last_run_at: iso(-45 * 60_000) }, NOW).stale).toBe(false);
    expect(evaluateWatchdogHeartbeat({ last_run_at: iso(-45 * 60_000 - 1) }, NOW).stale).toBe(true);
  });

  it('fails closed on a missing row or an unreadable timestamp', () => {
    expect(evaluateWatchdogHeartbeat(null, NOW)).toEqual({
      lastRunAt: null,
      stale: true,
      staleAfterMinutes: 45,
    });
    expect(evaluateWatchdogHeartbeat({ last_run_at: 'not-a-date' }, NOW)).toEqual({
      lastRunAt: null,
      stale: true,
      staleAfterMinutes: 45,
    });
  });

  it('does not treat clock skew into the future as silence', () => {
    expect(evaluateWatchdogHeartbeat({ last_run_at: iso(5 * 60_000) }, NOW).stale).toBe(false);
  });

  it('upserts the singleton row with merge-duplicates and minimal return', async () => {
    const calls: Array<{ path: string; init: unknown }> = [];
    await writeWatchdogHeartbeat(async (path, init) => {
      calls.push({ path, init });
    }, iso(0));
    expect(calls).toEqual([
      {
        path: 'ice_watchdog_state?on_conflict=id',
        init: {
          method: 'POST',
          headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: JSON.stringify({ id: 'watchdog', last_run_at: iso(0) }),
        },
      },
    ]);
  });

  it('propagates a heartbeat write failure', async () => {
    await expect(
      writeWatchdogHeartbeat(async () => {
        throw new Error('heartbeat unavailable');
      }, iso(0))
    ).rejects.toThrow('heartbeat unavailable');
  });

  it('records only when the run applied alerts', async () => {
    const calls: unknown[] = [];
    const write = async (path: string, init: unknown) => {
      calls.push({ path, init });
    };
    await recordWatchdogHeartbeat({ skipAlerts: true, runAt: iso(0), write });
    expect(calls).toHaveLength(0);
    await recordWatchdogHeartbeat({ skipAlerts: false, runAt: iso(0), write });
    expect(calls).toHaveLength(1);
  });

  it('propagates a failure from the recorded heartbeat', async () => {
    await expect(
      recordWatchdogHeartbeat({
        skipAlerts: false,
        runAt: iso(0),
        write: async () => {
          throw new Error('heartbeat unavailable');
        },
      })
    ).rejects.toThrow('heartbeat unavailable');
  });
});

describe('stale fingerprint constant', () => {
  it('stays in step with the alerts the builder can raise', () => {
    // The retirement list is derived from this constant, so a new stale alert
    // added to `buildStaleCrawlAlerts` without updating it would be raisable
    // and never retirable. This fails first, by name.
    const stale = evaluateIceCrawlHealth(
      healthRow({
        last_source_crawl_at: '2026-11-20T00:00:00Z',
        last_source_crawl_attempt_at: '2026-11-20T00:00:00Z',
        last_discovery_at: '2026-11-20T00:00:00Z',
        last_scan_at: '2026-11-20T00:00:00Z',
      }),
      NOW
    );

    expect(
      buildStaleCrawlAlerts(stale)
        .map((alert) => alert.fingerprint)
        .sort()
    ).toEqual([...STALE_ALERT_FINGERPRINTS].sort());
  });
});

describe('unobserved evaluations', () => {
  it('does not retire schedule alerts from an unknown evaluation', () => {
    // `buildStaleCrawlAlerts` raises nothing for `unknown`, so treating it as
    // observed would close every stale alert on a read that saw nothing. Only
    // the exhausted count, which was read, may be retired.
    const unknown = {
      ...evaluateIceCrawlHealth(healthRow(), NOW),
      status: 'unknown' as const,
    };

    expect(planOperationalAlerts(unknown, 0).resolve).toEqual(['ice-discoveries-exhausted']);
    expect(planOperationalAlerts(unknown, 5).raise.map((alert) => alert.fingerprint)).toEqual([
      'ice-discoveries-exhausted',
    ]);
  });
});
