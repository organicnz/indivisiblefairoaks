#!/usr/bin/env bun
/**
 * Read the Supabase-side truth for the ICE pipeline, optionally trigger one
 * bounded edge scan, and record/resolve durable operational alerts.
 *
 * This is the watchdog, not a synthetic "is the function deployed" probe. It
 * reads `ice_scan_health` (edge scan freshness, pending backlog, evidence
 * count), `ice_crawl_health` (last successful approved-source crawl and
 * discovery ticks) and `ice_cron_health` (the actual pg_cron job state), so a
 * schedule that silently stopped firing is a failure even while the HTTP
 * endpoint still answers.
 *
 * Stale source-crawl or discovery schedules are upserted into
 * `ice_operational_alerts` with a stable fingerprint. A fresh schedule resolves
 * its alert. The same alert is shown by `/api/health`.
 *
 *   bun scripts/check-ice-scan-health.mjs
 *   bun scripts/check-ice-scan-health.mjs --trigger
 *   bun scripts/check-ice-scan-health.mjs --trigger --max-age-min 60
 *   bun scripts/check-ice-scan-health.mjs --install-only
 *   bun scripts/check-ice-scan-health.mjs --no-alerts
 *   bun scripts/check-ice-scan-health.mjs --summary-file /tmp/health.json
 *
 * `--install-only` answers the delivery question rather than the operational
 * one: are the pg_cron jobs this pipeline installs present, active and not
 * last-failing? Pipeline freshness is then *reported* with the owner action
 * rather than failed. The `Supabase` workflow uses it because its job installs
 * the schedule and must not be red for an operational outage it cannot fix —
 * a stale crawl there would block `Migration History` for every migration
 * while production is down, which is a delivery gate that can never report.
 * Freshness stays a hard failure in `ice-scan-watchdog.yml`, which runs every
 * 20 minutes, opens one durable issue and owns the alert rows.
 *
 * Requires NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (service role).
 * Exit 0 = healthy (or, with --install-only, installed); exit 1 = stale,
 * missing schedule, failed run, failed trigger, failed alert write or failed
 * heartbeat write; exit 2 = pipeline healthy but a provider account needs its
 * owner (the workflow opens the provider-quota issue and keeps the job green).
 * No secret is ever printed.
 *
 * Every run that applies alerts also upserts the `watchdog` row in
 * `ice_watchdog_state`; `/api/health` reports it as `watchdog.lastRunAt` and
 * `stale` after 45 minutes. `--no-alerts` (alert-free) and `--install-only`
 * (delivery) deliberately do not write it; `--no-alerts --trigger` can still
 * wake the scanner without claiming the watchdog completed.
 */
import {
  applyOperationalAlertPlan,
  crawlDispatchMissing,
  DISCOVERY_WINDOW_MINUTES,
  describeIceScanFailure,
  evaluateIceCrawlHealth,
  formatAgeMinutes,
  planOperationalAlerts,
  providerThrottleAlert,
  recordWatchdogHeartbeat,
  SOURCE_CRAWL_WINDOW_MINUTES,
  stalePipelineOwnerAction,
  watchdogExitCode,
} from '../src/lib/ice-crawl-health.ts';
import {
  ICE_DISCOVERY_MAX_REQUEUES,
  ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS,
} from '../src/lib/ice-crawl-types.ts';

const supabaseUrl = (Bun.env.NEXT_PUBLIC_SUPABASE_URL ?? Bun.env.SUPABASE_URL ?? '')
  .trim()
  .replace(/\/+$/, '');
const serviceKey = (Bun.env.SUPABASE_SECRET_KEY ?? Bun.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim();

const args = process.argv.slice(2);
const trigger = args.includes('--trigger');
const jsonOutput = args.includes('--json');
const requireRuns = args.includes('--require-runs');
const installOnly = args.includes('--install-only');
// The watchdog owns the alert rows; a delivery job that also writes them would
// race it for no benefit.
const skipAlerts = args.includes('--no-alerts') || installOnly;
const summaryFileIndex = args.indexOf('--summary-file');
const summaryFile =
  summaryFileIndex >= 0 && args[summaryFileIndex + 1] ? args[summaryFileIndex + 1] : null;

// Both flags ask for the gate --install-only turns off, and a flag a tool does
// not understand is not a failure — it is a request that silently did nothing.
if (installOnly && (trigger || requireRuns)) {
  console.error(
    '--install-only verifies the installed schedule; --trigger and --require-runs ask it to gate on freshness.'
  );
  console.error('Use them on their own to wake the scanner and require fresh runs.');
  process.exit(1);
}

function numberFlag(name, fallback) {
  const index = args.indexOf(name);
  if (index < 0) return fallback;
  const value = Number(args[index + 1]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

const maxAgeMin = numberFlag('--max-age-min', 45);
const intakeAgeMin = numberFlag('--intake-age-min', 20);
const crawlAgeMin = numberFlag('--crawl-age-min', SOURCE_CRAWL_WINDOW_MINUTES);
const discoveryAgeMin = numberFlag('--discovery-age-min', DISCOVERY_WINDOW_MINUTES);

if (!supabaseUrl || !serviceKey) {
  console.error('ERROR: NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY are required.');
  process.exit(1);
}

const headers = {
  // New `sb_secret_` keys are not JWTs; `ice-scan` reads this header directly
  // and performs its own constant-time check.
  apikey: serviceKey,
  // PostgREST resolves the role from the JWT: on the self-hosted stack the
  // service key is a signed JWT, and `apikey` alone is read as anon, so a
  // write to a service-role-only table fails RLS. Sending both works with
  // either key shape.
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

async function rest(path, init = {}) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: { ...headers, ...init.headers },
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${path}: HTTP ${response.status}${text ? ` ${text.slice(0, 300)}` : ''}`);
  }
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${path}: invalid JSON response`);
  }
}

/**
 * Count rows without transferring them. PostgREST returns the total in
 * `content-range` when asked, which is how this watchdog reports a table it
 * does not otherwise read.
 */
async function countRows(path) {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    method: 'HEAD',
    headers: { ...headers, Prefer: 'count=exact', Range: '0-0' },
  });
  if (!response.ok) return null;
  const total = Number(response.headers.get('content-range')?.split('/')[1]);
  return Number.isFinite(total) ? total : null;
}

function ageMinutes(value) {
  if (!value) return null;
  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) return null;
  return Math.max(0, (Date.now() - parsed) / 60_000);
}

async function triggerOnce() {
  const response = await fetch(`${supabaseUrl}/functions/v1/ice-scan?mode=both&limit=6`, {
    method: 'POST',
    headers,
    body: '{}',
    signal: AbortSignal.timeout(120_000),
  });
  const text = await response.text();
  if (!response.ok) {
    // Keep the reason the function gave. This message becomes the durable
    // outage issue, which is the only channel an owner reads.
    const failure = describeIceScanFailure(response.status, text);
    const error = new Error(failure.message);
    error.status = response.status;
    error.retryable = failure.retryable;
    throw error;
  }
  // A gateway error page is not JSON; a successful response that will not
  // parse is reported as the raw text it was.
  try {
    return JSON.parse(text) ?? { raw: text.slice(0, 300) };
  } catch {
    return { raw: text.slice(0, 300) };
  }
}

/** A fresh deployment can answer 404/503 for a few seconds while the gateway
 *  propagates the new function route. Retry only that startup window. */
async function triggerScan() {
  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await triggerOnce();
    } catch (error) {
      lastError = error;
      // A response the function produced is an answer, not a startup gap.
      // Retrying it would record another run and spend another batch of model
      // calls on a condition that will not change in five seconds.
      if (error?.retryable === false) break;
      if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 5_000));
    }
  }
  throw lastError;
}

function staleFailure(label, job) {
  const age = job.ageMinutes;
  return `${label} has not succeeded ${
    age === null ? 'yet' : `for ${formatAgeMinutes(age)}`
  } (limit ${job.windowMinutes}m; last success ${job.lastSuccessAt ?? 'never'})`;
}

const failures = [];
const warnings = [];
// Owner actions do not fail the run: the pipeline is serving. They are durable
// `ice_operational_alerts` rows, which is what survives past this log.
const ownerActions = [];
/** Stale approved-source schedules. Under --install-only the owner action
 *  reports these instead, so they are not also printed as terse duplicates. */
const stale = [];

let health = null;
let cron = [];
let runs = [];
let crawlHealth = null;
let crawlHealthError = null;
let triggerResult = null;
let triggerFailure = null;
let alertsRecorded = false;
let activeAlertFingerprints = [];

if (trigger) {
  try {
    triggerResult = await triggerScan();
    if (triggerResult?.ok === false) {
      failures.push(`scan trigger returned ok=false: ${triggerResult.error ?? 'unknown error'}`);
    }
    if (triggerResult?.intake?.skipped) {
      warnings.push(`intake skipped: ${triggerResult.intake.skipped}`);
    }
    if (triggerResult?.discovery?.skipped) {
      warnings.push(`discovery skipped: ${triggerResult.discovery.skipped}`);
    }
    if (triggerResult?.intake?.status === 'deferred') {
      warnings.push(
        `scan trigger deferred the intake: ${
          triggerResult.intake.throttleReason ?? 'AI providers are rate-limited'
        }`
      );
    }
  } catch (error) {
    // A failed trigger must not blind the watchdog to crawl staleness. The
    // message already names the status and every reason the body gave.
    triggerFailure = {
      status: error?.status ?? null,
      retryable: error?.retryable ?? null,
      message: error instanceof Error ? error.message : String(error),
    };
    failures.push(triggerFailure.message);
  }
}

// Read the crawl view independently so an edge-scan read failure still records
// source-crawl alerts.
try {
  [crawlHealth] = await rest('ice_crawl_health?select=*');
} catch (error) {
  crawlHealthError = error instanceof Error ? error.message : String(error);
}

let edgeReadFailed = false;
try {
  [health] = await rest('ice_scan_health?select=*');
  cron = await rest('ice_cron_health?select=*&order=jobname.asc');
  runs = await rest(
    'ice_scan_runs?select=id,job,mode,status,started_at,finished_at,duration_ms,found,queued,processed,reports,images,remaining&order=started_at.desc&limit=6'
  );
} catch (error) {
  edgeReadFailed = true;
  failures.push(
    `Supabase edge health read failed: ${error instanceof Error ? error.message : String(error)}`
  );
}

if (!edgeReadFailed && !health) {
  failures.push('ice_scan_health returned no row (migration missing?)');
}

// Whether the cooldown rows were actually read. The workflow may close the
// provider-quota issue only on an observed clear: a refused connection reports
// zero owner actions because nothing was read, which is not "the quota is gone".
const cooldownsObserved = !edgeReadFailed && Boolean(health);

const providerCooldowns = Array.isArray(health?.provider_cooldowns)
  ? health.provider_cooldowns
  : [];
const throttleUntil = health?.provider_throttled_until ?? null;
const throttleUntilMs = throttleUntil ? Date.parse(throttleUntil) : Number.NaN;
const throttleActive = !Number.isNaN(throttleUntilMs) && throttleUntilMs > Date.now();
// The severity lives in `providerThrottleAlert` so it is tested: a closed gate
// on a spent quota or a persistent rate-limit is a failure, a provider-only
// quota block is an owner action (the intake still works), a brief window is a
// warning, and install-only never fails (it verifies the schedule, not the
// pipeline). Every level is still reported: silence would make a deferred
// pipeline look like a healthy one, and a spent balance invisible.
const throttleAlert = providerThrottleAlert({
  providers: providerCooldowns,
  throttledUntil: throttleUntil,
  kind: health?.provider_throttle_kind ?? null,
  reason: health?.provider_throttle_reason ?? null,
  deferredRuns24h: Number(health?.deferred_runs_24h ?? 0),
  installOnly,
});
if (throttleAlert.level === 'failure') failures.push(throttleAlert.message);
else if (throttleAlert.level === 'owner-action') ownerActions.push(throttleAlert.message);
else if (throttleAlert.level === 'warning') warnings.push(throttleAlert.message);

// Requeue overdue exhausted candidates before counting. `exhausted` is a
// cooldown, not a terminal state: a row gets a fresh budget after the cooldown
// and is skipped terminally once the cycle maximum is spent. So the count below
// is only rows past the cooldown, which means the requeue did not run — the
// condition this watchdog owns. The write is idempotent; the app-side tick may
// have already done it.
let requeueResult = null;
let requeueFailure = { failed: false, detail: '' };
try {
  const row = await rest('rpc/requeue_exhausted_ice_crawl_discoveries', {
    method: 'POST',
    body: JSON.stringify({
      p_limit: 200,
      p_cooldown: `${ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS} hours`,
      p_max_requeues: ICE_DISCOVERY_MAX_REQUEUES,
    }),
  });
  const [value] = Array.isArray(row) ? row : [row];
  requeueResult = {
    requeued: Number(value?.requeued ?? 0),
    skipped: Number(value?.skipped ?? 0),
  };
} catch (error) {
  // A missing migration is a delivery fault, not a reason to skip the rest of
  // the audit: the other gates still run and the failure is named. The plan
  // also raises a durable alert, so a pass that fails with no overdue rows
  // cannot look clean from /api/health.
  const detail = error instanceof Error ? error.message : String(error);
  failures.push(`discovery requeue failed: ${detail}`);
  requeueFailure = { failed: true, detail };
}

let exhaustedDiscoveries = null;
const exhaustedCutoff = new Date(
  Date.now() - ICE_DISCOVERY_REQUEUE_COOLDOWN_HOURS * 60 * 60 * 1_000
).toISOString();
try {
  exhaustedDiscoveries = await countRows(
    `ice_crawl_discoveries?select=id&status=eq.exhausted&exhausted_at=lt.${encodeURIComponent(
      exhaustedCutoff
    )}`
  );
} catch {
  // The count is diagnostics; an unreadable table must not mask the real gates.
}

if (exhaustedDiscoveries === null) {
  // Named, so a stale `last_seen_at` has an explanation: the alert stays open
  // because the condition was never checked, not because it is still true.
  warnings.push(
    'exhausted discovery count is unreadable; the ice-discoveries-exhausted alert is left as it was'
  );
}

const crawlEvaluation = crawlHealth
  ? evaluateIceCrawlHealth(crawlHealth, Date.now(), {
      sourceCrawlMinutes: crawlAgeMin,
      discoveryMinutes: discoveryAgeMin,
    })
  : null;

if (!crawlHealth) {
  failures.push(
    `source crawl health unavailable: ${
      crawlHealthError ?? 'ice_crawl_health returned no row'
    }`
  );
} else if (crawlEvaluation) {
  if (crawlEvaluation.sourceCrawl.stale) {
    stale.push(staleFailure('source crawl', crawlEvaluation.sourceCrawl));
    if (crawlDispatchMissing(crawlEvaluation.sourceCrawl)) {
      const attemptAge = crawlEvaluation.sourceCrawl.attemptAgeMinutes;
      stale.push(
        `source crawl has recorded no tick since ${
          crawlEvaluation.sourceCrawl.lastAttemptAt ?? 'ever'
        }${
          attemptAge === null ? '' : ` (${formatAgeMinutes(attemptAge)})`
        }; the scheduled HTTP call is not reaching the crawler`
      );
    }
  }
  if (crawlEvaluation.discovery.stale) {
    stale.push(staleFailure('discovery', crawlEvaluation.discovery));
  }
}

const runAt = new Date().toISOString();
if (!skipAlerts) {
  // One plan for raising and retiring. The fingerprints live in
  // `planOperationalAlerts`, so a condition cannot be raised by this path and
  // never retired by it, and a failed read cannot retire anything.
  const plan = planOperationalAlerts(
    crawlEvaluation ?? null,
    exhaustedDiscoveries,
    {
      alert: throttleAlert,
      // A failed health read cannot retire the quota alert; only an observed one
      // can, the same rule the stale and exhausted alerts follow.
      observed: Boolean(health),
    },
    requeueFailure
  );
  try {
    await applyOperationalAlertPlan(plan, rest, runAt);
    alertsRecorded = true;
    activeAlertFingerprints = plan.raise.map((alert) => alert.fingerprint);
  } catch (error) {
    failures.push(
      `operational alert write failed: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }

}

// The watchdog's own heartbeat, written even when the pipeline is unhealthy:
// `stale` is about the verifier having stopped, not about the crawl. A failed
// write is a failure of this run, not a silently missing heartbeat.
// `recordWatchdogHeartbeat` owns the skip decision, so a delivery probe or an
// alert-free check cannot make a dead scheduler look alive.
try {
  await recordWatchdogHeartbeat({
    skipAlerts,
    runAt,
    write: (path, init) => rest(path, init),
  });
} catch (error) {
  failures.push(
    `watchdog heartbeat write failed: ${
      error instanceof Error ? error.message : String(error)
    }`
  );
}

let lastFinishedAge = null;
let lastDiscoveryAge = null;
let lastIntakeAge = null;

if (!edgeReadFailed) {
  lastFinishedAge = ageMinutes(health?.last_finished_at);
  lastDiscoveryAge = ageMinutes(health?.last_discovery_at);
  lastIntakeAge = ageMinutes(health?.last_intake_at);

  // Computed only in watchdog mode: these have no owner-action equivalent, so
  // --install-only does not report them at all.
  if (!installOnly && (requireRuns || trigger)) {
    if (lastFinishedAge === null) {
      failures.push('no successful scan run has ever been recorded');
    } else if (lastFinishedAge > maxAgeMin) {
      failures.push(
        `last successful scan is ${formatAgeMinutes(lastFinishedAge)} old (limit ${maxAgeMin}m)`
      );
    }
  }

  if ((exhaustedDiscoveries ?? 0) > 0) {
    warnings.push(
      `${exhaustedDiscoveries} discoveries are exhausted: automatic retry budget spent, kept in the review queue with their last failure reason`
    );
  }
  if (!installOnly && (health?.pending_discoveries ?? 0) > 0) {
    if (lastIntakeAge === null || lastIntakeAge > intakeAgeMin) {
      failures.push(
        `${health.pending_discoveries} pending discoveries and intake last finished ${formatAgeMinutes(
          lastIntakeAge
        )} ago`
      );
    }
  }

  // Every row this pipeline installs is required here, including the crawl
  // dispatch: it is the one whose absence a freshness warning cannot tell
  // apart from a successful enqueue.
  const requiredJobs = [
    'ice-scan-discover',
    'ice-scan-intake',
    'ice-source-crawl',
    'ice-watchdog',
  ];
  for (const name of requiredJobs) {
    const job = cron.find((row) => row.jobname === name);
    if (!job) {
      failures.push(`pg_cron job ${name} is missing`);
      continue;
    }
    if (job.active !== true) failures.push(`pg_cron job ${name} is inactive`);
    if (job.last_status === 'failed') {
      failures.push(`pg_cron job ${name} last run failed: ${job.last_message || 'no message'}`);
    }
  }
}

// Resolve the schedule findings last, so every check above contributes. In
// install-only mode the owner action is the report; the terse duplicates would
// say the same thing three times for one condition.
if (installOnly) {
  if (crawlEvaluation) warnings.push(...stalePipelineOwnerAction(crawlEvaluation));
} else {
  failures.push(...stale);
}

if (jsonOutput) {
  console.log(
    JSON.stringify(
      {
        ok: failures.length === 0,
        failures,
        warnings,
        ownerActions,
        health,
        cron,
        runs,
        exhaustedDiscoveries,
        requeue: requeueResult,
        providers: {
          throttledUntil: throttleActive ? throttleUntil : null,
          kind: health?.provider_throttle_kind ?? null,
          reason: health?.provider_throttle_reason ?? null,
          cooldowns: providerCooldowns,
        },
        trigger: triggerResult,
        triggerFailure,
        crawl: {
          health: crawlHealth,
          evaluation: crawlEvaluation,
          alertsRecorded,
          activeAlertFingerprints,
        },
      },
      null,
      2
    )
  );
} else {
  console.log('ICE pipeline health');
  console.log(
    `  last successful tick : ${crawlEvaluation?.lastSuccessfulTickAt ?? 'never'}`
  );
  console.log(
    `  source crawl         : ${
      crawlEvaluation ? formatAgeMinutes(crawlEvaluation.sourceCrawl.ageMinutes) : 'unknown'
    } (window ${crawlAgeMin}m; last status ${
      crawlEvaluation?.sourceCrawl.lastStatus ?? 'unknown'
    })`
  );
  console.log(
    `  discovery            : ${
      crawlEvaluation ? formatAgeMinutes(crawlEvaluation.discovery.ageMinutes) : 'unknown'
    } (window ${discoveryAgeMin}m)`
  );
  console.log(
    `  active alerts        : ${crawlHealth?.active_alert_count ?? '?'}${
      alertsRecorded
        ? ` (watchdog active: ${activeAlertFingerprints.join(', ') || 'none'})`
        : ''
    }`
  );
  console.log(
    `  edge scan            : ${formatAgeMinutes(lastFinishedAge)} (${
      health?.last_finished_at ?? 'never'
    })`
  );
  console.log(`  discovery runs       : ${formatAgeMinutes(lastDiscoveryAge)}`);
  console.log(`  intake               : ${formatAgeMinutes(lastIntakeAge)}`);
  console.log(
    `  AI providers        : ${
      throttleActive
        ? `throttled until ${throttleUntil} (${health?.provider_throttle_kind ?? 'rate-limit'})`
        : providerCooldowns.some((row) => row.provider !== 'all')
          ? `partly throttled (${providerCooldowns
              .filter((row) => row.provider !== 'all')
              .map((row) => row.provider)
              .join(', ')}); another provider is serving`
          : 'available'
    }`
  );
  console.log(`  pending discoveries : ${health?.pending_discoveries ?? '?'}`);
  console.log(
    `  exhausted candidates: ${exhaustedDiscoveries ?? '?'} overdue${
      requeueResult ? ` (requeued ${requeueResult.requeued}, skipped ${requeueResult.skipped} this run)` : ''
    }`
  );
  console.log(`  unconfirmed reports : ${health?.unconfirmed_reports ?? '?'}`);
  console.log(
    `  evidence images     : ${health?.evidence_images ?? '?'} (last ${formatAgeMinutes(
      ageMinutes(health?.last_image_at)
    )})`
  );
  console.log('  pg_cron:');
  for (const job of cron) {
    console.log(
      `    ${job.jobname.padEnd(30)} active=${job.active} last=${
        job.last_status ?? 'never'
      } ${job.last_start ?? ''}`
    );
  }
  console.log('  recent runs:');
  for (const run of runs) {
    console.log(
      `    ${run.started_at} ${run.mode.padEnd(8)} ${run.status.padEnd(8)} found=${run.found} queued=${run.queued} processed=${run.processed} reports=${run.reports} images=${run.images} remaining=${run.remaining ?? '?'}`
    );
  }
  if (triggerResult) {
    console.log(
      `  trigger: discovery found=${triggerResult.discovery?.found ?? 0} queued=${
        triggerResult.discovery?.queued ?? 0
      }; intake processed=${triggerResult.intake?.processed ?? 0} reports=${
        triggerResult.intake?.reports ?? 0
      }`
    );
  }
  if (installOnly) {
    console.log(
      '  install-only: schedule verified; pipeline freshness is gated by ice-scan-watchdog.yml'
    );
  }
  for (const warning of warnings) console.log(`  warn: ${warning}`);
  for (const action of ownerActions) console.log(`  action: ${action}`);
  for (const failure of failures) console.error(`  FAIL: ${failure}`);
}

// A machine channel for the workflow, so it does not have to infer the owner
// action from the exit code: a pipeline failure and a cleared quota can share
// status 1. Written before exit; a failed write is itself a failure.
if (summaryFile) {
  try {
    await Bun.write(
      summaryFile,
      JSON.stringify({
        failures: failures.length,
        warnings: warnings.length,
        ownerActions: ownerActions.length,
        observed: cooldownsObserved,
      })
    );
  } catch (error) {
    failures.push(`summary write failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

process.exit(watchdogExitCode(failures.length, ownerActions.length));
