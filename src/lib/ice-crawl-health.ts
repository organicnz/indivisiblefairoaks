import type { IceCrawlSummary } from './ice-crawl-types';

/**
 * Expected windows for the two schedules that feed the ICE archive:
 *
 *   - `ice-source-crawl` runs every 10 minutes (pg_cron).
 *   - `ice-scan-discover` runs every 15 minutes (pg_cron).
 *
 * Four missed ticks is the alert threshold. That absorbs one slow deploy, a
 * transient 5xx from the app or edge gateway, and a queue delay without hiding
 * a scheduler that has actually stopped. Keep these values in one place: the
 * watchdog script and `/api/health` must agree on what "stale" means.
 */
export const SOURCE_CRAWL_WINDOW_MINUTES = 45;
export const DISCOVERY_WINDOW_MINUTES = 60;

/**
 * How long the watchdog may itself be silent before `/api/health` says so.
 *
 * The workflow asks GitHub for a run every 20 minutes; 45 minutes tolerates
 * two missed ticks and a delayed start without turning a single slow run into
 * a stale alarm. This is the application's half of the dead-man's switch: the
 * heartbeat row is written by the watchdog, and this threshold decides when
 * its absence is a state rather than an assumption.
 */
export const WATCHDOG_STALE_AFTER_MINUTES = 45;

export type IceCrawlTickStatus = 'ok' | 'degraded' | 'failed' | 'skipped';

export type IceCrawlTickSourceResult = {
  source: string;
  summary: IceCrawlSummary | { error: string };
};

export type IceCrawlTickSummary = {
  status: IceCrawlTickStatus;
  sources: number;
  reports: number;
  errors: string[];
};

export type IceOperationalAlert = {
  kind: string;
  severity: 'warning' | 'critical';
  message: string;
  last_seen_at: string;
};

/** The single row returned by `ice_crawl_health`. */
export type IceCrawlHealthRow = {
  last_source_crawl_at: string | null;
  last_source_crawl_status: string | null;
  last_source_crawl_reports: number | null;
  last_source_crawl_attempt_at: string | null;
  last_discovery_at: string | null;
  last_scan_at: string | null;
  active_alerts: IceOperationalAlert[] | null;
  active_alert_count?: number | null;
  checked_at: string | null;
  // Added with the provider-cooldown migration; optional so a view read from a
  // database that has not applied it yet is not a parse error.
  provider_throttled_until?: string | null;
  provider_throttle_kind?: string | null;
  provider_throttle_reason?: string | null;
  provider_cooldowns?: ProviderThrottleRow[] | null;
};

/**
 * Why the AI screen is not spending calls right now.
 *
 * This is deliberately separate from `status`: the crawl can be perfectly
 * fresh while the screener is deferred, and a throttle is not a stale
 * scheduler. `/api/health` reports both, so a monitor can tell "the job stopped"
 * from "the job ran and deliberately did nothing".
 */
export type IceProviderThrottle = {
  throttledUntil: string | null;
  kind: string | null;
  reason: string | null;
};

export type ProviderThrottleRow = {
  provider?: unknown;
  kind?: unknown;
  reason?: unknown;
  failures?: unknown;
  until?: unknown;
};

/** One real provider that is cooling, for `/api/health`. */
export type IceProviderCooling = {
  provider: string;
  kind: string;
  until: string;
  failures: number;
};

/**
 * Active per-provider rows, with the synthetic `all` gate removed.
 *
 * The gate answers "is the intake deferred"; these rows answer "which account
 * is out of balance while the other one works". The crawl stays `ok` when only
 * a provider is cooling, so this is the only place `/api/health` can show the
 * account block that still needs the owner.
 */
export function activeProviderCooling(
  rows: readonly ProviderThrottleRow[] | null | undefined,
  now = Date.now()
): IceProviderCooling[] {
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row) => row && typeof row.provider === 'string' && row.provider !== 'all')
    .filter((row) => typeof row.until === 'string' && Date.parse(row.until) > now)
    .map((row) => ({
      provider: String(row.provider),
      kind: typeof row.kind === 'string' ? row.kind : 'rate-limit',
      until: String(row.until),
      failures: typeof row.failures === 'number' ? row.failures : 0,
    }));
}

/**
 * Provider bodies are written for an API client, not for a durable GitHub
 * issue. They can carry a tenant identifier (Groq names the organization) and
 * a full JSON document. This keeps the readable part and drops the identifiers;
 * the diagnostic detail stays in the service-only table.
 */
export function sanitizeProviderDetail(value: string): string {
  return value
    .replace(/\borg_[A-Za-z0-9]+/g, 'org_…')
    .replace(/\b[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, '…@…')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

/**
 * What the watchdog should say about an active provider cooldown.
 *
 * Four levels, because four different things are true:
 *
 * - `none` — no cooldown is active.
 * - `warning` — a rate-limit window, or a single refusal. The pipeline resumes
 *   by itself; silence would hide a deferred pipeline, but it is not an issue.
 * - `owner-action` — a provider is out of quota while another one serves. The
 *   intake is working, so this is not a failure and `crawl.status` stays `ok`,
 *   but a spent balance does not fix itself. The watchdog records it as a
 *   durable operational alert, which is the channel that survives the log.
 * - `failure` — a closed gate on a spent quota (waiting does not fix it) or
 *   three consecutive refusals (this is not a brief window). Both defer the
 *   intake, so they open the durable outage issue.
 *
 * `--install-only` never fails on either: that job verifies the schedule, and a
 * provider quota must not block migrations behind it.
 */
export type ProviderThrottleAlert = {
  level: 'none' | 'warning' | 'owner-action' | 'failure';
  message: string;
};

export function providerThrottleAlert(input: {
  providers?: readonly ProviderThrottleRow[] | null;
  throttledUntil?: string | null;
  kind?: string | null;
  reason?: string | null;
  deferredRuns24h?: number;
  installOnly?: boolean;
  now?: number;
}): ProviderThrottleAlert {
  const now = input.now ?? Date.now();
  const gateUntil = input.throttledUntil ?? null;
  const gateMs = gateUntil ? Date.parse(gateUntil) : Number.NaN;
  const gateActive = Boolean(gateUntil) && !Number.isNaN(gateMs) && gateMs > now;

  // The view only returns active rows, but a caller in a test may hand over a
  // stale one. An unreadable `until` is treated as active: the row exists.
  const rows = (input.providers ?? []).filter((row) => {
    if (!row || typeof row.provider !== 'string' || row.provider === 'all') return false;
    const until = typeof row.until === 'string' ? Date.parse(row.until) : Number.NaN;
    return Number.isNaN(until) || until > now;
  });

  if (!gateActive && rows.length === 0) return { level: 'none', message: '' };

  const quota = input.kind === 'quota' || rows.some((row) => row.kind === 'quota');
  const failures = Math.max(
    0,
    ...rows.map((row) => (typeof row.failures === 'number' ? row.failures : 0))
  );
  const persistent = failures >= 3;
  const deferred = Math.max(0, Math.floor(input.deferredRuns24h ?? 0));
  const suffix = deferred > 0 ? ` ${deferred} deferred run(s) in the last 24 hours.` : '';
  const named = rows
    .map(
      (row) =>
        `${String(row.provider)} until ${String(row.until ?? 'unknown')}: ${sanitizeProviderDetail(
          String(row.reason ?? '')
        )}`
    )
    .filter((line) => !line.endsWith(': '))
    .join('; ');
  const detail = named || sanitizeProviderDetail(input.reason ?? '') || 'no provider detail';

  // A provider cooling while another serves is not a deferred pipeline: the
  // batch gate is open, so this never marks the crawl degraded and never fails
  // the watchdog. A spent quota is still an owner action — an empty balance
  // does not fix itself — and it is recorded as a durable alert rather than
  // left as a printed line. A brief rate window stays a warning.
  if (!gateActive) {
    const action = quota
      ? 'Owner action: recharge the provider account or raise its plan'
      : 'No action needed; the provider retries when its window clears';
    return {
      level: quota && !input.installOnly ? 'owner-action' : 'warning',
      message: `AI provider cooling while another serves — ${detail}. The intake is not deferred. ${action}.${suffix}`,
    };
  }

  const level: ProviderThrottleAlert['level'] =
    !input.installOnly && (quota || persistent) ? 'failure' : 'warning';
  const action = quota
    ? 'recharge the provider account or raise its plan'
    : persistent
      ? 'check the provider status and limit; three consecutive refusals are not a brief window'
      : 'no action needed; the intake retries when the window clears';

  return {
    level,
    message: `AI providers are throttled until ${gateUntil}: ${detail} — ${action}; candidates are kept and the intake resumes automatically.${suffix}`,
  };
}

export type IceCrawlHealthWindows = {
  sourceCrawlMinutes: number;
  discoveryMinutes: number;
};

export type IceCrawlJobHealth = {
  lastSuccessAt: string | null;
  ageMinutes: number | null;
  windowMinutes: number;
  stale: boolean;
};

export type IceCrawlSourceHealth = IceCrawlJobHealth & {
  lastStatus: string | null;
  lastReports: number | null;
  lastAttemptAt: string | null;
  attemptAgeMinutes: number | null;
};

export type IceCrawlHealthEvaluation = {
  // `degraded` is a fresh scheduler whose screen is deliberately deferred;
  // it is not `stale` (the job stopped) and not `ok` (reports are flowing).
  status: 'ok' | 'degraded' | 'stale' | 'unknown';
  lastSuccessfulTickAt: string | null;
  sourceCrawl: IceCrawlSourceHealth;
  discovery: IceCrawlJobHealth;
  alerts: IceOperationalAlert[];
  providers: IceProviderThrottle;
  checkedAt: string | null;
};

export type IceCrawlOperationalAlert = {
  fingerprint: string;
  kind: string;
  severity: 'warning' | 'critical';
  message: string;
  details: Record<string, unknown>;
};

/** The durable alert for a provider that is out of quota while another serves. */
export const PROVIDER_QUOTA_ALERT_FINGERPRINT = 'provider-quota-blocked';

/**
 * The durable alert for a requeue pass that did not run.
 *
 * The count of overdue rows is evidence of a failed requeue only when there is
 * something to count. A failed RPC with a zero count — a missing migration, a
 * permissions change, an invalid argument — leaves the backlog unretried while
 * `/api/health` would otherwise look clean. This alert is raised from the
 * attempt itself, so the failure is durable even when no row has aged past its
 * cooldown yet.
 */
export const REQUEUE_FAILED_ALERT_FINGERPRINT = 'ice-requeue-failed';

/** One durable row for a requeue attempt that failed. */
export function buildRequeueFailureAlert(detail: string): IceCrawlOperationalAlert {
  const clean = detail.replace(/\s+/g, ' ').trim().slice(0, 300) || 'no detail';
  return {
    fingerprint: REQUEUE_FAILED_ALERT_FINGERPRINT,
    kind: REQUEUE_FAILED_ALERT_FINGERPRINT,
    severity: 'critical',
    message: `Discovery requeue failed: ${clean}. Exhausted candidates cannot return to the queue until this pass works; the intake and the watchdog call the same function.`,
    details: { detail: clean },
  };
}

/**
 * Turn an owner-action classification into the alert row the watchdog writes.
 *
 * The message is the classifier's own, not a second copy: the printed line and
 * the durable row cannot drift apart. Severity is `critical` because a spent
 * balance needs a human even though the pipeline is not deferred.
 */
function buildProviderQuotaAlert(
  alert: ProviderThrottleAlert | null
): IceCrawlOperationalAlert | null {
  if (alert?.level !== 'owner-action') return null;
  return {
    fingerprint: PROVIDER_QUOTA_ALERT_FINGERPRINT,
    kind: PROVIDER_QUOTA_ALERT_FINGERPRINT,
    severity: 'critical',
    message: alert.message,
    details: {},
  };
}

/**
 * The watchdog's exit code, which the workflow maps to a notification channel.
 *
 * 0 = healthy, 1 = pipeline failure, 2 = the pipeline serves but a provider
 * account needs its owner (a spent quota). Keeping 2 separate is what lets the
 * job stay green and still open the owner-action issue: a failure would insist
 * the pipeline is down, and 0 would let the healthy resolver close the issue
 * while the balance is still empty.
 */
export function watchdogExitCode(failures: number, ownerActions: number): 0 | 1 | 2 {
  if (failures > 0) return 1;
  return ownerActions > 0 ? 2 : 0;
}

/** Every stale-schedule fingerprint this watchdog owns. */
export const STALE_ALERT_FINGERPRINTS = [
  'stale-source-crawl',
  'crawl-dispatch-failed',
  'stale-discovery',
] as const;

const MAX_RECORDED_ERRORS = 20;
const MAX_ERROR_LENGTH = 300;

/** Reduce one full rotation to the row the watchdog and health view store. */
export function summarizeIceCrawlTick(
  results: readonly IceCrawlTickSourceResult[]
): IceCrawlTickSummary {
  const errors: string[] = [];
  let reports = 0;
  let failed = 0;
  let partial = 0;

  for (const result of results) {
    if ('error' in result.summary) {
      failed += 1;
      errors.push(`${result.source}: ${result.summary.error}`);
      continue;
    }

    const summary = result.summary;
    reports += summary.reportsFound;

    if (summary.status === 'error') {
      failed += 1;
      errors.push(`${result.source}: ${summary.errors[0] ?? 'crawl failed'}`);
      continue;
    }

    if (summary.status === 'partial' || summary.status === 'blocked') {
      partial += 1;
      if (summary.status === 'blocked' && summary.errors.length === 0) {
        errors.push(`${result.source}: ${summary.note || 'source blocked'}`);
      }
      // A partial crawl is degraded even when every skipped URL was a budget
      // stop rather than a page error. Name the source and the reason anyway:
      // an empty `errors` array makes the tick impossible to diagnose from
      // `ice_crawl_ticks` alone (the production 2026-11-28 06:30 tick did
      // exactly that).
      if (summary.status === 'partial' && summary.errors.length === 0) {
        const reason = summary.note || `${summary.skipped} discovered URL(s) skipped`;
        errors.push(`${result.source}: partial crawl; ${reason}`);
      }
    }

    for (const error of summary.errors) {
      errors.push(`${result.source}: ${error}`);
    }
  }

  const status: IceCrawlTickStatus =
    results.length === 0
      ? 'skipped'
      : failed === results.length
        ? 'failed'
        : failed > 0 || partial > 0
          ? 'degraded'
          : 'ok';

  return {
    status,
    sources: results.length,
    reports,
    errors: errors.slice(0, MAX_RECORDED_ERRORS).map((error) => error.slice(0, MAX_ERROR_LENGTH)),
  };
}

export function minutesSince(value: string | null, now = Date.now()): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, (now - parsed) / 60_000);
}

export function formatAgeMinutes(minutes: number | null): string {
  if (minutes === null) return 'never';
  if (minutes < 1) return '<1m';
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))}m`;
  if (minutes < 60 * 24) return `${(minutes / 60).toFixed(1)}h`;
  return `${(minutes / 60 / 24).toFixed(1)}d`;
}

function newestIso(values: Array<string | null>): string | null {
  let newest: { iso: string; time: number } | null = null;
  for (const value of values) {
    if (!value) continue;
    const time = Date.parse(value);
    if (!Number.isFinite(time)) continue;
    if (!newest || time > newest.time) newest = { iso: value, time };
  }
  return newest?.iso ?? null;
}

/** The single row returned by `ice_watchdog_state`. */
export type WatchdogHeartbeatRow = {
  last_run_at: string;
};

export type WatchdogHeartbeat = {
  lastRunAt: string | null;
  stale: boolean;
  staleAfterMinutes: number;
};

/**
 * Evaluate the watchdog's own heartbeat. A missing row, an unreadable
 * timestamp, or a run older than the window is stale; a future timestamp
 * (clock skew) is not, because it is not evidence of silence.
 */
export function evaluateWatchdogHeartbeat(
  row: WatchdogHeartbeatRow | null,
  nowMs: number = Date.now()
): WatchdogHeartbeat {
  const lastRunAt = row?.last_run_at ?? null;
  const parsed = lastRunAt === null ? Number.NaN : Date.parse(lastRunAt);
  const readable = Number.isFinite(parsed);
  return {
    lastRunAt: readable ? lastRunAt : null,
    stale: !readable || nowMs - parsed > WATCHDOG_STALE_AFTER_MINUTES * 60_000,
    staleAfterMinutes: WATCHDOG_STALE_AFTER_MINUTES,
  };
}

/** The narrow slice of PostgREST the heartbeat needs. */
export type WatchdogHeartbeatWriter = (
  path: string,
  init: { method: string; headers: Record<string, string>; body: string }
) => Promise<unknown>;

/**
 * Upsert the single heartbeat row. The writer is a parameter so the payload and
 * the failure path are testable without a server; the script passes its own
 * service-role `rest`, so this adds neither a credential nor a provider call.
 */
export async function writeWatchdogHeartbeat(
  write: WatchdogHeartbeatWriter,
  runAt: string
): Promise<void> {
  await write('ice_watchdog_state?on_conflict=id', {
    method: 'POST',
    headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
    body: JSON.stringify({ id: 'watchdog', last_run_at: runAt }),
  });
}

/**
 * The script-level decision: only a run that applied alerts claims liveness.
 * Kept beside the writer so the skip path is tested with the payload; the
 * script still gates the alert plan separately, so the two modes cannot diverge
 * by accident.
 */
export async function recordWatchdogHeartbeat(input: {
  skipAlerts: boolean;
  runAt: string;
  write: WatchdogHeartbeatWriter;
}): Promise<void> {
  if (input.skipAlerts) return;
  await writeWatchdogHeartbeat(input.write, input.runAt);
}

/**
 * A missing row means the health view itself is unavailable (usually a
 * migration that has not landed yet), which is `unknown`, not `stale`.
 * A present row with no successful tick is stale: the schedule exists and has
 * never produced a success.
 */
export function evaluateIceCrawlHealth(
  row: IceCrawlHealthRow | null,
  now = Date.now(),
  windows: Partial<IceCrawlHealthWindows> = {}
): IceCrawlHealthEvaluation {
  const sourceWindow = windows.sourceCrawlMinutes ?? SOURCE_CRAWL_WINDOW_MINUTES;
  const discoveryWindow = windows.discoveryMinutes ?? DISCOVERY_WINDOW_MINUTES;

  if (!row) {
    return {
      status: 'unknown',
      lastSuccessfulTickAt: null,
      sourceCrawl: {
        lastSuccessAt: null,
        ageMinutes: null,
        windowMinutes: sourceWindow,
        stale: false,
        lastStatus: null,
        lastReports: null,
        lastAttemptAt: null,
        attemptAgeMinutes: null,
      },
      discovery: {
        lastSuccessAt: null,
        ageMinutes: null,
        windowMinutes: discoveryWindow,
        stale: false,
      },
      alerts: [],
      providers: { throttledUntil: null, kind: null, reason: null },
      checkedAt: null,
    };
  }

  const sourceAge = minutesSince(row.last_source_crawl_at, now);
  const sourceAttemptAge = minutesSince(row.last_source_crawl_attempt_at, now);
  const discoveryAge = minutesSince(row.last_discovery_at, now);
  const sourceStale = sourceAge === null || sourceAge > sourceWindow;
  const discoveryStale = discoveryAge === null || discoveryAge > discoveryWindow;
  const throttleUntil = row.provider_throttled_until ?? null;
  const throttleMs = throttleUntil ? Date.parse(throttleUntil) : Number.NaN;
  const providers: IceProviderThrottle =
    Number.isNaN(throttleMs) || throttleMs <= now
      ? { throttledUntil: null, kind: null, reason: null }
      : {
          throttledUntil: throttleUntil,
          kind: row.provider_throttle_kind ?? null,
          reason: row.provider_throttle_reason ?? null,
        };

  return {
    status: sourceStale || discoveryStale ? 'stale' : providers.throttledUntil ? 'degraded' : 'ok',
    lastSuccessfulTickAt: newestIso([row.last_source_crawl_at, row.last_discovery_at]),
    sourceCrawl: {
      lastSuccessAt: row.last_source_crawl_at,
      ageMinutes: sourceAge,
      windowMinutes: sourceWindow,
      stale: sourceStale,
      lastStatus: row.last_source_crawl_status,
      lastReports: row.last_source_crawl_reports,
      lastAttemptAt: row.last_source_crawl_attempt_at,
      attemptAgeMinutes: sourceAttemptAge,
    },
    discovery: {
      lastSuccessAt: row.last_discovery_at,
      ageMinutes: discoveryAge,
      windowMinutes: discoveryWindow,
      stale: discoveryStale,
    },
    alerts: Array.isArray(row.active_alerts) ? row.active_alerts : [],
    providers,
    checkedAt: row.checked_at,
  };
}

/**
 * True when the scheduled call has not reached the crawler within its window.
 *
 * This is the only evidence that the request actually arrived. pg_cron only
 * enqueues, so a gateway 402/503 — a blocked deployment — leaves the cron job
 * reporting success with no attempt recorded. The predicate lives here once
 * because three call sites need it: the durable dispatch alert, the watchdog's
 * inline finding, and the owner action.
 */
export function crawlDispatchMissing(sourceCrawl: IceCrawlSourceHealth): boolean {
  return (
    sourceCrawl.attemptAgeMinutes === null ||
    sourceCrawl.attemptAgeMinutes > sourceCrawl.windowMinutes
  );
}

/**
 * What an owner has to do when the schedule is installed but the pipeline is
 * stale.
 *
 * The distinction that matters is between "the crawl ran and failed" and "the
 * scheduled call never reached the app". pg_cron cannot tell them apart —
 * `net.http_post` only enqueues, so the job reports success even when the
 * gateway rejects the call — and a blocked or undeployed production release
 * looks exactly like a broken crawler except that no tick records an attempt
 * at all. Naming the wrong one sends an owner to the crawler for a deployment
 * problem, which is what the 2026-11-28 outage did for three days.
 *
 * These are warnings on the delivery path (the schedule is installed; the
 * pipeline is not the thing that job ships) and failures in the watchdog.
 */
export function stalePipelineOwnerAction(health: IceCrawlHealthEvaluation): string[] {
  if (health.status === 'unknown') return [];
  const actions: string[] = [];

  if (health.sourceCrawl.stale) {
    const age = formatAgeMinutes(health.sourceCrawl.ageMinutes);

    if (crawlDispatchMissing(health.sourceCrawl)) {
      actions.push(
        `The scheduled source crawl has not reached the app for ${age} (limit ` +
          `${health.sourceCrawl.windowMinutes}m) while pg_cron reports the enqueue as ` +
          'succeeded. Check that production is actually serving: a stopped container, ' +
          'a down tunnel or a release that is not running rejects every scheduled ' +
          'call and leaves no crawl tick. Owner action: bring the host back ' +
          '(docs/ops/self-hosted-backend.md), then re-run the watchdog.'
      );
    } else {
      actions.push(
        `The source crawl is reaching the app but has not succeeded for ${age} (limit ` +
          `${health.sourceCrawl.windowMinutes}m); its last tick was ` +
          `${health.sourceCrawl.lastStatus ?? 'unknown'}. Owner action: read the ` +
          'errors recorded in `ice_crawl_ticks`, then re-run the crawl or the watchdog.'
      );
    }
  }

  if (health.discovery.stale) {
    actions.push(
      `Discovery has not succeeded for ${formatAgeMinutes(
        health.discovery.ageMinutes
      )} (limit ${health.discovery.windowMinutes}m). Owner action: check the ` +
        '`ice-scan-discover` pg_cron job status and the `ice-scan` edge function log.'
    );
  }

  return actions;
}

const MAX_FAILURE_DETAIL_CHARS = 200;
const MAX_FAILURE_DETAILS = 4;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function collectFailureText(value: unknown, into: string[]): void {
  if (typeof value !== 'string') return;
  // Kept whole so two reasons that share a long prefix stay two reasons, and
  // so the `(+N more)` count is the number of distinct failures rather than
  // the number of distinct first 200 characters.
  const normalized = value.replace(/\s+/g, ' ').trim();
  if (normalized) into.push(normalized);
}

export type IceScanFailure = {
  /** One line naming the status and every distinct reason the body gave. */
  message: string;
  /** True only when the function never answered — a gateway or transport fault. */
  retryable: boolean;
};

/**
 * Turn a non-2xx `ice-scan` response into a diagnosis, and say whether it is
 * worth retrying.
 *
 * The scan refuses a run with `ok: false` and a body that already names why:
 * `errors`, `intake.fatal` and the per-phase `errors`. The watchdog used to
 * paste a 300-character prefix of that body into the durable outage issue, so
 * the field that explained the outage sat past the cut while a provider
 * cooldown warning — the least relevant field in the response — survived it.
 * The alert is the only channel an owner reads, so parse it instead.
 *
 * `retryable` is the other half of the answer. A body carrying `ok` means the
 * function ran and refused; retrying it records another run and spends another
 * batch of model calls on a condition that will not change in five seconds.
 * Only a response that never reached the function — a gateway 404/502 while a
 * deployment propagates — is worth another attempt.
 */
export function describeIceScanFailure(status: number, text: string): IceScanFailure {
  let body: Record<string, unknown> | null = null;
  if (text.trim()) {
    try {
      body = asRecord(JSON.parse(text));
    } catch {
      body = null;
    }
  }

  // The function's answers always carry this shape, including `ok`. Naming the
  // rest of it matters: a body whose `ok` arrived as anything but a boolean
  // would otherwise be read as a gateway fault and retried three times, which
  // is exactly the behaviour this diagnosis exists to stop.
  const answered =
    body !== null &&
    ('ok' in body || 'intake' in body || 'discovery' in body || 'startedAt' in body);

  const reasons: string[] = [];
  if (body) {
    collectFailureText(body.error, reasons);

    // The designated whole-batch cause is collected before the generic list:
    // with more than MAX_FAILURE_DETAILS reasons the tail is elided, and this
    // is the one an owner has to read.
    const intake = asRecord(body.intake);
    if (intake) collectFailureText(intake.fatal, reasons);

    // The per-candidate reasons are where the provider detail lands (for
    // example "AI screen unavailable (HTTP 502: primary: provider-429)").
    // Only the first few: a batch of nine usually repeats one reason.
    if (intake && Array.isArray(intake.outcomes)) {
      for (const outcome of intake.outcomes.slice(0, 3)) {
        const record = asRecord(outcome);
        if (record) collectFailureText(record.reason, reasons);
      }
    }

    if (Array.isArray(body.errors)) {
      for (const error of body.errors) collectFailureText(error, reasons);
    }

    if (intake && Array.isArray(intake.errors)) {
      for (const error of intake.errors) collectFailureText(error, reasons);
    }

    const discovery = asRecord(body.discovery);
    if (discovery && Array.isArray(discovery.errors)) {
      for (const error of discovery.errors) collectFailureText(error, reasons);
    }
  }

  const unique = [...new Set(reasons)].map((reason) =>
    reason.length > MAX_FAILURE_DETAIL_CHARS
      ? `${reason.slice(0, MAX_FAILURE_DETAIL_CHARS)}…`
      : reason
  );
  const shown = unique.slice(0, MAX_FAILURE_DETAILS);
  const omitted = unique.length - shown.length;
  let diagnosis = '';
  if (shown.length > 0) {
    diagnosis = `${shown.join('; ')}${omitted > 0 ? ` (+${omitted} more)` : ''}`;
  } else if (!answered) {
    // Only a body that did not parse as the scan's own answer is worth
    // quoting: `{"ok":true}` on a 500 is noise, not a diagnosis.
    const raw = text.replace(/\s+/g, ' ').trim();
    diagnosis =
      raw.length > MAX_FAILURE_DETAIL_CHARS ? `${raw.slice(0, MAX_FAILURE_DETAIL_CHARS)}…` : raw;
  }

  return {
    message: `ice-scan trigger failed: HTTP ${status}${diagnosis ? ` — ${diagnosis}` : ''}`,
    retryable: !answered,
  };
}

/** One clear, fingerprint-stable alert per stale schedule. */
export function buildStaleCrawlAlerts(
  health: IceCrawlHealthEvaluation
): IceCrawlOperationalAlert[] {
  if (health.status === 'unknown') return [];

  const alerts: IceCrawlOperationalAlert[] = [];

  if (health.sourceCrawl.stale) {
    const age = health.sourceCrawl.ageMinutes;
    alerts.push({
      fingerprint: 'stale-source-crawl',
      kind: 'stale-source-crawl',
      severity: 'critical',
      message: `Scheduled source crawl has not succeeded ${
        age === null ? 'yet' : `for ${formatAgeMinutes(age)}`
      } (limit ${health.sourceCrawl.windowMinutes}m). Last success: ${
        health.sourceCrawl.lastSuccessAt ?? 'never'
      }; last status: ${health.sourceCrawl.lastStatus ?? 'none'}.`,
      details: {
        job: 'ice-source-crawl',
        lastSuccessAt: health.sourceCrawl.lastSuccessAt,
        lastAttemptAt: health.sourceCrawl.lastAttemptAt,
        lastStatus: health.sourceCrawl.lastStatus,
        ageMinutes: age === null ? null : Number(age.toFixed(1)),
        windowMinutes: health.sourceCrawl.windowMinutes,
      },
    });

    // A stale success and a stale attempt are different failures. The first
    // says the crawl ran and failed (or degraded); this one says the scheduled
    // HTTP call never reached the route at all. pg_cron cannot distinguish
    // those: `net.http_post` only enqueues, so the job still reports success
    // when a gateway 402/503 blocks the call. Record the missing attempt as
    // its own durable alert so the existing watchdog escalates it without a
    // human reading the cron ledger.
    if (crawlDispatchMissing(health.sourceCrawl)) {
      const attemptAge = health.sourceCrawl.attemptAgeMinutes;
      alerts.push({
        fingerprint: 'crawl-dispatch-failed',
        kind: 'crawl-dispatch-failed',
        severity: 'critical',
        message: `Scheduled source crawl has not reached the crawler${
          attemptAge === null ? ' yet' : ` for ${formatAgeMinutes(attemptAge)}`
        } (limit ${health.sourceCrawl.windowMinutes}m). No crawl tick has recorded an attempt${
          health.sourceCrawl.lastAttemptAt ? ` since ${health.sourceCrawl.lastAttemptAt}` : ''
        }; pg_cron may still report the enqueue as succeeded. Check the deployment/gateway and the pg_net response.`,
        details: {
          job: 'ice-source-crawl',
          lastSuccessAt: health.sourceCrawl.lastSuccessAt,
          lastAttemptAt: health.sourceCrawl.lastAttemptAt,
          attemptAgeMinutes: attemptAge === null ? null : Number(attemptAge.toFixed(1)),
          windowMinutes: health.sourceCrawl.windowMinutes,
        },
      });
    }
  }

  if (health.discovery.stale) {
    const age = health.discovery.ageMinutes;
    alerts.push({
      fingerprint: 'stale-discovery',
      kind: 'stale-discovery',
      severity: 'warning',
      message: `Scheduled discovery has not succeeded ${
        age === null ? 'yet' : `for ${formatAgeMinutes(age)}`
      } (limit ${health.discovery.windowMinutes}m). Last success: ${
        health.discovery.lastSuccessAt ?? 'never'
      }.`,
      details: {
        job: 'ice-scan-discover',
        lastSuccessAt: health.discovery.lastSuccessAt,
        ageMinutes: age === null ? null : Number(age.toFixed(1)),
        windowMinutes: health.discovery.windowMinutes,
      },
    });
  }

  return alerts;
}

/**
 * Candidates that are past their requeue window.
 *
 * `exhausted` is a cooldown, not a terminal state: the requeue function returns
 * a row to `pending` with a fresh budget, and only skips it after the cycle
 * maximum. So a non-zero count here does not mean "a candidate failed"; it
 * means the requeue itself did not run. That is the condition this alert owns,
 * and it is a warning rather than a failure because a deploy must not be
 * blocked while one backlog row waits for its next pass.
 */
export function buildExhaustedDiscoveryAlert(
  count: number | null
): IceCrawlOperationalAlert | null {
  if (count === null || count <= 0) return null;
  return {
    fingerprint: 'ice-discoveries-exhausted',
    kind: 'ice-discoveries-exhausted',
    severity: 'warning',
    message: `${count} ICE discovery candidate(s) are past their requeue window; the automatic requeue did not run. They stay in the review queue with their last failure reason until the next requeue pass.`,
    details: { count },
  };
}

/** Every fingerprint this watchdog owns; it both raises and retires these. */
export type OperationalAlertPlan = {
  raise: IceCrawlOperationalAlert[];
  /** Conditions this run observed and found clear. */
  resolve: string[];
};

/**
 * The whole alert lifecycle for one watchdog run: what to raise, and what this
 * run is entitled to retire.
 *
 * Retirement is the half that is easy to get wrong. An alert is closed only
 * when the condition was **observed** and is absent — not when the read that
 * would have found it failed. "We could not look" is not "it is clear", and a
 * count that errored must leave the open row open, or the alert disappears
 * during exactly the failure it was opened for.
 *
 * Both halves live here rather than in the script so the list of fingerprints
 * has one owner: a condition cannot be raised by one path and never retired by
 * another.
 */
export function planOperationalAlerts(
  health: IceCrawlHealthEvaluation | null,
  exhaustedDiscoveries: number | null,
  providerQuota?: { alert: ProviderThrottleAlert | null; observed: boolean } | null,
  requeueFailure?: { failed: boolean; detail: string } | null
): OperationalAlertPlan {
  const raise = health ? buildStaleCrawlAlerts(health) : [];
  const exhausted = buildExhaustedDiscoveryAlert(exhaustedDiscoveries);
  if (exhausted) raise.push(exhausted);
  if (requeueFailure?.failed) raise.push(buildRequeueFailureAlert(requeueFailure.detail));
  const quota = buildProviderQuotaAlert(providerQuota?.alert ?? null);
  if (quota) raise.push(quota);

  const raised = new Set(raise.map((alert) => alert.fingerprint));
  // An `unknown` evaluation saw nothing — `buildStaleCrawlAlerts` returns no
  // alerts for it, so treating it as observed would retire every stale alert on
  // a read that failed. Only a real evaluation counts.
  const observed: string[] =
    health && health.status !== 'unknown' ? [...STALE_ALERT_FINGERPRINTS] : [];
  // An unreadable count is not a cleared condition.
  if (exhaustedDiscoveries !== null) observed.push('ice-discoveries-exhausted');
  // Only a successful read of the cooldown rows can retire the quota alert; a
  // failed health read must leave it open, like every other observed condition.
  if (providerQuota?.observed) observed.push(PROVIDER_QUOTA_ALERT_FINGERPRINT);
  // The requeue is attempted on every pass, so a successful attempt is an
  // observation that can retire the failure alert. A failed attempt is in
  // `raised`, and the filter below will not retire it.
  if (requeueFailure) observed.push(REQUEUE_FAILED_ALERT_FINGERPRINT);

  return { raise, resolve: observed.filter((fingerprint) => !raised.has(fingerprint)) };
}

/** The narrow slice of PostgREST the alert lifecycle needs. */
export type OperationalAlertWriter = (
  path: string,
  init: { method: string; headers: Record<string, string>; body: string }
) => Promise<unknown>;

/**
 * Apply one plan: insert or refresh every raised condition in place, then close
 * every observed-and-clear one.
 *
 * This lives beside `planOperationalAlerts` so the decision and the write are
 * the same module and can be tested together. The writer is a parameter, which
 * is what lets a test assert the exact rows a run would touch without a server
 * or a second code path. The PATCH is scoped to `resolved_at=is.null`, so
 * re-running it is harmless and it can never rewrite history.
 */
export async function applyOperationalAlertPlan(
  plan: OperationalAlertPlan,
  write: OperationalAlertWriter,
  nowIso: string
): Promise<void> {
  for (const alert of plan.raise) {
    // Two writes, deliberately. The insert sets both timestamps from the same
    // clock reading and is ignored on conflict, so a refresh can never move
    // `first_seen_at`; the PATCH then refreshes the row (including reopening a
    // resolved one) and advances `last_seen_at`. A single upsert cannot do
    // both: it would either overwrite `first_seen_at` or leave `last_seen_at`
    // on the database default, which was the source of rows whose first sighting
    // was later than their last.
    await write('ice_operational_alerts?on_conflict=fingerprint', {
      method: 'POST',
      headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
      body: JSON.stringify({
        ...alert,
        first_seen_at: nowIso,
        last_seen_at: nowIso,
        resolved_at: null,
      }),
    });
    await write(`ice_operational_alerts?fingerprint=eq.${alert.fingerprint}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ ...alert, last_seen_at: nowIso, resolved_at: null }),
    });
  }

  for (const fingerprint of plan.resolve) {
    await write(`ice_operational_alerts?fingerprint=eq.${fingerprint}&resolved_at=is.null`, {
      method: 'PATCH',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ resolved_at: nowIso }),
    });
  }
}
