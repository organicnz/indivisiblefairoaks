import {
  applyOperationalAlertPlan,
  evaluateIceCrawlHealth,
  type IceCrawlHealthEvaluation,
  type IceCrawlHealthRow,
  type OperationalAlertWriter,
  type ProviderThrottleRow,
  planOperationalAlerts,
  providerThrottleAlert,
  recordWatchdogHeartbeat,
} from '@/lib/ice-crawl-health';
import {
  ICE_DISCOVERY_MAX_REQUEUES,
  ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS,
} from '@/lib/ice-crawl-types';

/**
 * One application-side watchdog pass.
 *
 * The GitHub workflow is the independent auditor, but GitHub's scheduled
 * workflows are best-effort: on 2026-12-09 the twenty-minute job had not run
 * for three and a half hours, so `/api/health` reported `watchdog.stale` while
 * every other signal was fresh. A dead-man's switch that depends on the least
 * reliable scheduler is not a switch. This run is driven by pg_cron beside the
 * crawl itself, so the heartbeat advances on the same schedule as the pipeline
 * it measures.
 *
 * The pass owns the pipeline conditions it can fix or describe:
 *
 *   - requeue candidates whose retry budget is spent (or skip them terminally);
 *   - raise and retire the stale-crawl, exhausted-backlog and failed-requeue
 *     alerts;
 *   - advance the heartbeat, but only when the alert plan was applied.
 *
 * It deliberately leaves the provider-quota alert to the GitHub workflow. That
 * alert is an owner channel (a spent balance needs a human), not a liveness
 * signal, and two writers for it would add no information. The current
 * cooldown state is still reported in the result and by `/api/health`.
 */
export type IceWatchdogRunResult = {
  ok: boolean;
  failures: string[];
  warnings: string[];
  ownerActions: string[];
  heartbeat: string;
  heartbeatWritten: boolean;
  crawlStatus: IceCrawlHealthEvaluation['status'] | 'unknown';
  requeue: { requeued: number; skipped: number } | null;
  overdueExhausted: number | null;
  alerts: { raised: string[]; resolved: string[] };
};

type RestInit = {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
};

type ScanHealthRow = {
  provider_throttled_until?: string | null;
  provider_throttle_kind?: string | null;
  provider_throttle_reason?: string | null;
  provider_cooldowns?: ProviderThrottleRow[] | null;
  deferred_runs_24h?: number | null;
};

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Run one watchdog pass against the service-only views.
 *
 * The credentials are parameters, not module state, so the route can pass the
 * validated environment and a test can point at a fake server without touching
 * the process environment. `fetchImpl` and `now` are injected for the same
 * reason.
 */
export async function runIceWatchdog(input: {
  supabaseUrl: string;
  serviceKey: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
}): Promise<IceWatchdogRunResult> {
  const base = input.supabaseUrl.trim().replace(/\/+$/, '');
  const key = input.serviceKey.trim();
  const fetchImpl = input.fetchImpl ?? fetch;
  const nowMs = input.now?.() ?? Date.now();
  const runAt = new Date(nowMs).toISOString();
  const failures: string[] = [];
  const warnings: string[] = [];
  const ownerActions: string[] = [];

  if (!base || !key) {
    return {
      ok: false,
      failures: ['watchdog is not configured: Supabase URL and service key are required'],
      warnings,
      ownerActions,
      heartbeat: runAt,
      heartbeatWritten: false,
      crawlStatus: 'unknown',
      requeue: null,
      overdueExhausted: null,
      alerts: { raised: [], resolved: [] },
    };
  }

  const rest = async (path: string, init: RestInit = {}): Promise<Response> =>
    fetchImpl(`${base}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...init.headers,
      },
      signal: AbortSignal.timeout(5_000),
    });

  const write: OperationalAlertWriter = async (path, init) => {
    const response = await rest(path, init);
    if (!response.ok) {
      throw new Error(`${path}: HTTP ${response.status} ${(await response.text()).slice(0, 160)}`);
    }
    return null;
  };

  // 1. Requeue first, so the count below measures a requeue that did not run
  //    rather than the routine cooldown of a row that just spent its budget.
  //    The attempt itself is reported: a failed RPC with zero overdue rows is
  //    still a broken lifecycle, and the count alone would look clear.
  let requeue: { requeued: number; skipped: number } | null = null;
  let requeueFailure: { failed: boolean; detail: string } = { failed: false, detail: '' };
  try {
    const response = await rest('rpc/requeue_exhausted_ice_crawl_discoveries', {
      method: 'POST',
      body: JSON.stringify({
        p_limit: 100,
        p_cooldown: `${ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS} hours`,
        p_max_requeues: ICE_DISCOVERY_MAX_REQUEUES,
      }),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${(await response.text()).slice(0, 160)}`);
    }
    const data = (await response.json()) as Array<{ requeued?: unknown; skipped?: unknown }>;
    const [row] = Array.isArray(data) ? data : [];
    requeue = {
      requeued: Number(row?.requeued ?? 0),
      skipped: Number(row?.skipped ?? 0),
    };
  } catch (error) {
    const detail = messageOf(error);
    failures.push(`discovery requeue failed: ${detail}`);
    requeueFailure = { failed: true, detail };
  }

  // 2. Read the crawl view. A missing view is a real failure, not `unknown`:
  //    the watchdog exists to say so.
  let crawlRow: IceCrawlHealthRow | null = null;
  try {
    const response = await rest('ice_crawl_health?select=*');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const rows = (await response.json()) as IceCrawlHealthRow[];
    crawlRow = rows[0] ?? null;
    if (!crawlRow) failures.push('ice_crawl_health returned no row');
  } catch (error) {
    failures.push(`crawl health read failed: ${messageOf(error)}`);
  }

  // 3. Provider state is reported, not alerted on (see the header comment).
  let scanRow: ScanHealthRow | null = null;
  try {
    const response = await rest('ice_scan_health?select=*');
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const rows = (await response.json()) as ScanHealthRow[];
    scanRow = rows[0] ?? null;
  } catch (error) {
    warnings.push(`provider cooldown read failed: ${messageOf(error)}`);
  }

  if (scanRow) {
    const throttle = providerThrottleAlert({
      providers: scanRow.provider_cooldowns ?? [],
      throttledUntil: scanRow.provider_throttled_until ?? null,
      kind: scanRow.provider_throttle_kind ?? null,
      reason: scanRow.provider_throttle_reason ?? null,
      deferredRuns24h: Number(scanRow.deferred_runs_24h ?? 0),
      now: nowMs,
    });
    if (throttle.level === 'owner-action') ownerActions.push(throttle.message);
    else if (throttle.level === 'warning' || throttle.level === 'failure') {
      warnings.push(throttle.message);
    }
  }

  // 4. Only rows past the cooldown are evidence that requeue is broken; a row
  //    still inside its window is the design working.
  const cutoff = new Date(
    nowMs - ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS * 60 * 60 * 1_000
  ).toISOString();
  let overdueExhausted: number | null = null;
  try {
    const response = await rest(
      `ice_crawl_discoveries?select=id&status=eq.exhausted&exhausted_at=lt.${encodeURIComponent(cutoff)}`,
      { method: 'HEAD', headers: { Prefer: 'count=exact', Range: '0-0' } }
    );
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const total = Number(response.headers.get('content-range')?.split('/')[1]);
    overdueExhausted = Number.isFinite(total) ? total : null;
    if (overdueExhausted === null) {
      warnings.push('overdue exhausted count has no content-range total');
    }
  } catch (error) {
    warnings.push(`overdue exhausted count is unreadable: ${messageOf(error)}`);
  }

  // 5. Evaluate and apply the plan. `providerQuota` is deliberately omitted:
  //    the GitHub workflow owns that owner-action alert.
  const evaluation = crawlRow ? evaluateIceCrawlHealth(crawlRow, nowMs) : null;
  if (evaluation?.status === 'stale') {
    failures.push('a scheduled crawl is stale; the durable alert carries the detail');
  }

  const plan = planOperationalAlerts(evaluation, overdueExhausted, null, requeueFailure);
  let alertsApplied = false;
  try {
    await applyOperationalAlertPlan(plan, write, runAt);
    alertsApplied = true;
  } catch (error) {
    failures.push(`operational alert write failed: ${messageOf(error)}`);
  }

  // 6. A heartbeat means "this pass applied the alert plan", the same contract
  //    the script documents. An unhealthy pipeline still writes it: the switch
  //    reports the verifier, not the patient.
  let heartbeatWritten = false;
  if (alertsApplied) {
    try {
      await recordWatchdogHeartbeat({ skipAlerts: false, runAt, write });
      heartbeatWritten = true;
    } catch (error) {
      failures.push(`watchdog heartbeat write failed: ${messageOf(error)}`);
    }
  }

  return {
    ok: failures.length === 0,
    failures,
    warnings,
    ownerActions,
    heartbeat: runAt,
    heartbeatWritten,
    crawlStatus: evaluation?.status ?? 'unknown',
    requeue,
    overdueExhausted,
    alerts: {
      raised: plan.raise.map((alert) => alert.fingerprint),
      resolved: plan.resolve,
    },
  };
}
