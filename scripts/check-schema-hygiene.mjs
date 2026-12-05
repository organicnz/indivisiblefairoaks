#!/usr/bin/env bun
/**
 * Schema hygiene check — read-only, hosted project.
 *
 *   bun scripts/check-schema-hygiene.mjs
 *
 * ## Why this exists
 *
 * Four separate audits of this database each re-derived the same catalogue
 * queries by hand, and each found something the previous ones had missed:
 * three indexes duplicating a sibling, a service-only table whose privileges
 * were still granted to `anon` and `authenticated`, and a corpus of foreign
 * keys that had to be checked one by one to confirm they were all indexed.
 *
 * Those are not one-off findings. They are properties of the schema that drift
 * back as migrations accumulate, and the cost of re-deriving them by hand is
 * why they went unchecked between audits. A property worth checking twice is
 * worth a command.
 *
 * ## What it checks — seven invariants, from `pg_catalog` and the `cron` schema,
 * and two measurements
 *
 *   1. **Every table has RLS enabled.** A table created outside the migration
 *      flow — by a dashboard, a restore, an ad-hoc session — is invisible to
 *      `rls-table-guard.mjs`, which only reads staged migration SQL.
 *
 *   2. **No index duplicates or is covered by another.** An exact duplicate
 *      costs a write on every INSERT/UPDATE and buys nothing; an index whose
 *      columns are a prefix of a wider one is the same deal, because a
 *      composite btree serves every lookup the leading columns served. The
 *      comparison runs in `findRedundantIndexes`, not in the query: a
 *      self-join that deduplicated pairs by index *name* reported the pair only
 *      when the shorter index's name happened to sort first, so two identical
 *      schemas disagreed depending on what the indexes were called.
 *
 *   3. **Every foreign key has a leading index.** Without one, each parent
 *      delete and each join resolves the child by scanning it, and with RLS the
 *      check runs per row.
 *
 *   4. **No public role holds a privilege row-level security cannot govern,**
 *      and a service-only table grants the public roles nothing at all. RLS
 *      filters rows for SELECT/INSERT/UPDATE/DELETE. It does not govern
 *      TRUNCATE, REFERENCES, TRIGGER or MAINTAIN, so the policy count on the
 *      table is irrelevant to those four — which is why `search_rate_limit`
 *      needed a REVOKE rather than a policy. The earlier version of this check
 *      only looked at tables with zero policies, i.e. the one set where the
 *      grants had already been revoked, and was blind to the same privilege on
 *      every table it considered protected.
 *
 *   5. **The disk-IO retention job is scheduled and active.** Operational logs
 *      (`ice_scan_runs`, `ice_crawl_ticks`) and pg_cron's own
 *      `job_run_details` are append-only and every reader wants only the newest
 *      row. Without retention, each health read scans a table that grew by
 *      thousands of rows that day — the slow shape of an IO budget being spent.
 *      A restore or a dashboard edit can drop the job without any migration
 *      changing, which is why it is checked here rather than assumed.
 *
 *   6. **No statement spends an outsized amount of buffer, temp-file or WAL
 *      work.** This is
 *      `pg_stat_statements`, reduced to the numbers that identify an unindexed
 *      or write-heavy path: blocks touched per call, and pages dirtied, blocks
 *      spilled to temp files and WAL bytes per day. The per-call figure is *per
 *      call*, not
 *      cumulative, so it needs no baseline and does not drift with uptime — the
 *      property that makes it a gate rather than a dashboard. A statement that
 *      touches 8,000+ blocks (about 64 MB) on each of 100+ calls is doing work
 *      an index or a cache would remove. Hits count: a cached sequential scan
 *      reads no disk and still spends the CPU that makes a small instance look
 *      busy. Only statements over a `public` table are considered — PostgREST's
 *      schema-cache and catalogue introspection cost thousands of blocks per
 *      call by themselves and are not a property of this schema. If the extension is not installed the
 *      invariant is reported as SKIPPED, loudly — a skipped invariant is not a
 *      passed one, and the notice says so.
 *
 *   7. **No scheduled job is inactive or has stopped succeeding.** The rate
 *      measurement below reads fifteen minutes, which is the right window for
 *      the every-minute jobs and structurally blind to everything slower: an
 *      hourly or daily job reports `0/15m` between runs and the same `0/15m`
 *      after it dies. Comparing each job's last *successful* run with the
 *      interval its own schedule promises holds at every cadence inside the
 *      seven days of history the retention job keeps, and a job the migrations
 *      install but `cron.job` no longer has is a finding — reading only the rows
 *      that exist would report clean over a schedule a restore removed. Two
 *      states are reported rather than judged, because the evidence cannot
 *      decide them: a schedule whose window is longer than that history, and a
 *      job with no retained run at all — `cron.job` has no installation
 *      timestamp, so "installed a minute ago", "pruned before it could fail" and
 *      "recreated" are one row. A first run still in progress is reported too,
 *      not failed: the row exists before it succeeds.
 *
 * ## What this deliberately does NOT check — read before trusting a green
 *
 *   - **`auth` and `storage` schemas.** Their duplicate indexes are real (GoTrue
 *     and Storage ship several) and are not ours to drop. Only `public` is
 *     checked, because only `public` is ours.
 *   - **Whether a flagged index is actually unused.** `idx_scan = 0` is not
 *     evidence: a feature that ships tomorrow needs its index today, and this
 *     project has CRM tables with no traffic yet. Duplication is a schema fact;
 *     usage is a traffic fact, and only the first belongs in a gate.
 *   - **Query performance.** No EXPLAIN runs here. A missing index is a defect;
 *     a slow query may be a plan problem, a stat problem, or a cold catalogue.
 *   - **A schedule slower than the pruned history, and a recreated job.**
 *     `cron.job_run_details` keeps seven days, so a weekly job's window — two
 *     weeks and a quarter hour — is longer than its own evidence. Those are
 *     reported as not judged, never passed. A job recreated after a restore is
 *     indistinguishable from one that has never fired, because `cron.job` has no
 *     creation time; the report names it, which is all the evidence supports.
 *   - **Partitioned tables and indexes on expressions.** The prefix comparison
 *     reads `indkey`, which does not represent expression indexes faithfully, so
 *     those are excluded rather than mis-reported. `indpred IS NULL` does the
 *     same job for partial indexes — and that exclusion is load-bearing:
 *     `idx_crm_contacts_opted_in_id` and `crm_broadcasts_recent_idx` share keys
 *     with wider indexes and are *not* redundant, because their predicates make
 *     them far smaller. A naive key comparison flagged both.
 *
 * A finding here is a question, not a verdict: two indexes with the same columns
 * and different operator classes are not interchangeable, and the message names
 * both so a human can look. Dropping the wrong one is a performance regression
 * nobody notices until the data grows.
 */

/**
 * Privileges that row-level security does not govern.
 *
 * RLS intercepts SELECT, INSERT, UPDATE and DELETE. TRUNCATE empties a table
 * with no policy consulted at all; REFERENCES lets a role build a foreign key
 * onto rows it cannot read; TRIGGER lets it attach a trigger to the table; and
 * MAINTAIN (new in Postgres 17) covers VACUUM, ANALYZE and CLUSTER. A grant of
 * any of these survives every policy, so the policy count on the table is not
 * evidence about it.
 */
export const RLS_UNCOVERABLE_PRIVILEGES = ['TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN'];

const API = 'https://api.supabase.com';

const notice = (m) => console.log(`::notice::${m}`);
const error = (m) => console.log(`::error::${m}`);

/**
 * @param {string} query
 * @param {{ref: string, token: string}} creds
 * @returns {Promise<Record<string, unknown>[]>}
 */
async function api(query, { ref, token }) {
  const res = await fetch(`${API}/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Management API HTTP ${res.status}: ${text.slice(0, 300)}`);
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Management API returned non-JSON');
  }
  if (Array.isArray(parsed)) return parsed;
  for (const key of ['result', 'data', 'rows', 'results']) {
    if (Array.isArray(parsed?.[key])) return parsed[key];
  }
  throw new Error(`Unrecognized API response shape (keys: ${Object.keys(parsed ?? {}).join(',')})`);
}

/**
 * @typedef {{ table_name: string, index_name: string, is_unique: boolean, column_key: string }} IndexFact
 * @typedef {{ table_name: string, role_name: string, privilege: string, has_policy: boolean }} GrantFact
 */

/** Postgres booleans arrive as `true`/`false` through the API, but `'t'`/`'f'` is common enough to accept. */
const truthy = (value) => value === true || value === 't';

const sameColumns = (a, b) =>
  a.columns.length === b.columns.length && a.columns.every((c, i) => c === b.columns[i]);

const isStrictPrefix = (short, long) =>
  short.length < long.length && short.every((c, i) => c === long[i]);

/**
 * Indexes whose columns are duplicated, or covered by a sibling's leading columns.
 *
 * Every unordered pair is considered once, and the prefix test is asked in both
 * directions. That is the whole fix. The previous SQL applied
 * `a.name < b.name` around the *entire* predicate, so the asymmetric prefix
 * branch only ever saw the pair with the lexicographically earlier index on the
 * left: `zzz_short` beside `aaa_wide` produced no finding, while the same pair
 * named `aaa_short`/`zzz_wide` did.
 *
 * @param {IndexFact[]} rows
 * @returns {string[]}
 */
export function findRedundantIndexes(rows) {
  /** @type {Map<string, {name: string, columns: string[], unique: boolean}[]>} */
  const byTable = new Map();
  for (const row of rows) {
    const table = String(row.table_name);
    const columns = String(row.column_key ?? '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    // Expression and whole-row indexes are excluded by the query; a row with no
    // columns anyway cannot be compared, and guessing would be worse.
    if (columns.length === 0) continue;
    if (!byTable.has(table)) byTable.set(table, []);
    byTable.get(table).push({
      name: String(row.index_name),
      columns,
      unique: truthy(row.is_unique),
    });
  }

  const findings = [];
  for (const table of [...byTable.keys()].sort()) {
    const indexes = byTable
      .get(table)
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (let i = 0; i < indexes.length; i += 1) {
      for (let j = i + 1; j < indexes.length; j += 1) {
        const a = indexes[i];
        const b = indexes[j];
        if (sameColumns(a, b)) {
          // Two unique indexes on the same columns each enforce the constraint,
          // so neither is redundant. Otherwise name the one that is not carrying
          // a guarantee; with neither unique the choice is arbitrary, so it is
          // pinned to the name ordering rather than to query order.
          if (a.unique && b.unique) continue;
          const redundant = a.unique ? b : a;
          const kept = redundant === a ? b : a;
          findings.push(`${table}: ${redundant.name} vs ${kept.name} (identical columns)`);
        } else if (!a.unique && isStrictPrefix(a.columns, b.columns)) {
          findings.push(`${table}: ${a.name} vs ${b.name} (columns are a prefix)`);
        } else if (!b.unique && isStrictPrefix(b.columns, a.columns)) {
          findings.push(`${table}: ${b.name} vs ${a.name} (columns are a prefix)`);
        }
      }
    }
  }
  return findings;
}

/**
 * Grants held by `anon` or `authenticated` that RLS cannot take back, plus any
 * grant at all on a table with no policies.
 *
 * @param {GrantFact[]} rows
 * @returns {string[]}
 */
export function findUngovernedGrants(rows) {
  /** @type {Map<string, {hasPolicy: boolean, grants: {role: string, privilege: string}[]}>} */
  const byTable = new Map();
  for (const row of rows) {
    const table = String(row.table_name);
    const entry = byTable.get(table) ?? { hasPolicy: truthy(row.has_policy), grants: [] };
    entry.grants.push({ role: String(row.role_name), privilege: String(row.privilege) });
    byTable.set(table, entry);
  }

  const findings = [];
  for (const table of [...byTable.keys()].sort()) {
    const { hasPolicy, grants } = byTable.get(table);
    const roles = [...new Set(grants.map((g) => g.role))].sort().join(', ');
    const privileges = [...new Set(grants.map((g) => g.privilege))].sort();

    if (!hasPolicy) {
      findings.push(
        `${table}: grants to ${roles} (${privileges.join(', ')}) — no policies, so every row is denied, but the grants outlive the policy count`
      );
      continue;
    }

    const ungoverned = privileges.filter((p) => RLS_UNCOVERABLE_PRIVILEGES.includes(p));
    if (ungoverned.length > 0) {
      findings.push(
        `${table}: ${ungoverned.join(', ')} granted to ${roles} — row-level security does not govern ${
          ungoverned.length === 1 ? 'this privilege' : 'these privileges'
        }`
      );
    }
  }
  return findings;
}

/**
 * What the retention check can honestly say.
 *
 * Four states, each distinct: missing, failing, not running, scheduled and
 * succeeding. `active` alone collapses them into one.
 *
 * The effect test only applies after a successful run — before the first one
 * `oldest_run` is naturally older than the window, and reporting that as a
 * failure would make the gate's first day red for having just been installed.
 *
 * @param {Record<string, unknown>[]} rows
 * @returns {string[]}
 */
export function retentionFindings(rows) {
  const row = rows[0] ?? {};
  if (!truthy(row.active)) {
    return [
      'cron job prune-ice-operational-logs is missing or inactive — ' +
        'ice_scan_runs, ice_crawl_ticks and cron.job_run_details grow without bound, ' +
        'and every health read scans them',
    ];
  }
  if (row.last_status === 'failed') {
    return ['cron job prune-ice-operational-logs failed on its last run — the tables are still growing'];
  }
  const now = Date.now();
  const lastStart = row.last_start ? Date.parse(String(row.last_start)) : null;
  if (lastStart !== null && now - lastStart > 48 * 3_600_000) {
    return [
      `cron job prune-ice-operational-logs has not run since ${String(row.last_start)} — ` +
        'scheduled but not running',
    ];
  }
  const oldest = row.oldest_run ? Date.parse(String(row.oldest_run)) : null;
  if (row.last_status === 'succeeded' && oldest !== null && now - oldest > 8 * 24 * 3_600_000) {
    return [
      `pg_cron history still reaches back to ${String(row.oldest_run)} after a successful ` +
        'retention run — the delete is not taking effect (privilege or predicate)',
    ];
  }
  return [];
}

/**
 * The longest gap, in minutes, of a minute field that repeats on a step — or
 * `null` when the field is not one. Written out because a star-slash inside this
 * comment would end it.
 *
 * The range form needs the wrap, not just the step. `2-59/5` fires at 2, 7, …,
 * 57 and then at 2 past the next hour, so its gaps are all five minutes; but
 * `0-30/5` fires at 0, 5, …, 30 and then waits until 0 past the next hour, so
 * its longest gap is thirty. The step alone would call that a five-minute job
 * and fail it on a healthy night.
 */
function stepMinutes(field) {
  const every = /^\*\/(\d+)$/.exec(field);
  if (every) {
    const minutes = Number(every[1]);
    return Number.isFinite(minutes) && minutes > 0 ? minutes : null;
  }
  const range = /^(\d+)-(\d+)\/(\d+)$/.exec(field);
  if (!range) return null;
  const start = Number(range[1]);
  const end = Number(range[2]);
  const step = Number(range[3]);
  if (!(step > 0) || end < start || end > 59) return null;
  return Math.max(step, 60 - end + start);
}

/** An age a person can read, rounded once: `45m`, `3h10m`, `2d4h`. */
function formatAge(ms) {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 48) return rest === 0 ? `${hours}h` : `${hours}h${rest}m`;
  const days = Math.floor(hours / 24);
  const remainder = hours % 24;
  if (remainder === 0) return rest === 0 ? `${days}d` : `${days}d${rest}m`;
  return rest === 0 ? `${days}d${remainder}h` : `${days}d${remainder}h${rest}m`;
}

/**
 * The interval a cron expression promises, in minutes — or `null` when this
 * gate cannot read it.
 *
 * The gate needs an order of magnitude, not a scheduler. The question it has to
 * answer is how long "has not succeeded" can be before it means something, and
 * an expression pinned to a day or a month can only be rarer than one pinned to
 * an hour. Assuming the *longer* interval is the safe direction: it gives the
 * job more slack, so the check can under-report but cannot invent a failure.
 *
 * `null` is a real answer and is reported as one. The installed schedules are a
 * handful of simple shapes; a parser that guessed at the rest would move the
 * blind spot rather than close it, and this gate exists because a check that
 * cannot fail is worse than no check.
 *
 * @param {string} schedule
 * @returns {number | null} minutes
 */
export function cronPeriodMinutes(schedule) {
  const parts = String(schedule ?? '')
    .trim()
    .split(/\s+/);
  if (parts.length !== 5) return null;
  const [minute, hour, dayOfMonth, month, dayOfWeek] = parts;
  // A calendar-pinned expression runs at most weekly, monthly or yearly. The
  // longest of those is the safe assumption: a shorter one would fail a healthy
  // annual job for most of its life.
  if (month !== '*') return 366 * 24 * 60;
  if (dayOfWeek !== '*') return 7 * 24 * 60;
  if (dayOfMonth !== '*') return 31 * 24 * 60;
  if (hour === '*') {
    if (minute === '*') return 1;
    const step = stepMinutes(minute);
    if (step !== null) return step;
    return /^\d+$/.test(minute) ? 60 : null;
  }
  const hourStep = stepMinutes(hour);
  if (hourStep !== null) return /^\d+$/.test(minute) ? hourStep * 60 : null;
  if (/^\d+$/.test(hour)) return 24 * 60;
  return null;
}

/**
 * How far back pg_cron keeps its run log.
 *
 * `prune-ice-operational-logs` keeps seven days of `cron.job_run_details`
 * (migration 20261205120000). A schedule whose answer needs a longer window than
 * that cannot be judged from this table: the evidence is deleted before the
 * question is askable. The invariant says so instead of passing the job, and this
 * constant is the one place the two are tied together.
 */
const RETAINED_CRON_HISTORY_MS = 7 * 24 * 60 * 60_000;

/**
 * The schedules this repository's migrations install.
 *
 * `cron.job` can only answer "what exists"; a restore or a dashboard edit that
 * drops a job leaves nothing to read, and a check that only classifies the rows
 * it finds reports clean over the gap. The expected set is what makes absence
 * visible.
 *
 * Kept to the jobs the migrations own. The five ICE pipeline jobs are installed
 * by the watchdog and checked there — it fails on a missing, inactive or
 * failing one — so listing them here would give one absence two owners.
 * `prune-ice-operational-logs` is left to its own check for the same reason, and
 * that check is stronger than presence: it reads the effect.
 */
const MIGRATION_CRON_JOBS = [
  'deliver-admin-audit-outbox',
  'prune-error-reports',
  'prune-search-rate-limit',
  'sync-mobilize-events',
];

/**
 * What one job's retained history supports saying.
 *
 * One classifier, because the finding and the report must never disagree about
 * the same row: a job that ran and only failed is a finding, and a report line
 * that also called it healthy would be a second, wrong answer printed beside the
 * first.
 *
 * The states are deliberately more than pass/fail:
 *
 *   ok                   a success inside two periods and a quarter hour
 *   stalled              it used to succeed and has not inside that window
 *   never-succeeded      it has run, and every retained run failed
 *   inactive             somebody turned the schedule off
 *   never-ran            no retained run at all — see the caveat below
 *   unreadable-schedule  `cronPeriodMinutes` does not know the shape
 *   unreadable-timestamp a run row exists but its time will not parse
 *   not-judged           the answer needs more history than pg_cron keeps
 *
 * `never-ran` is not a finding, and that is a limit rather than a policy:
 * `cron.job` carries no installation timestamp, so a job installed a minute ago,
 * a job whose evidence was pruned before it could fail, and a job recreated by a
 * restore are the same row here. The report names it so it cannot be mistaken
 * for a passing job; the retention invariant owns the one job where a first run
 * is itself the property.
 *
 * @param {Record<string, unknown>} row
 * @param {number} [now]
 * @returns {{
 *   state: string,
 *   name: string,
 *   message?: string,
 *   period?: number,
 *   schedule?: string,
 *   lastSuccess?: number | null,
 * }}
 */
export function classifyCronJob(row, now = Date.now()) {
  const name = String(row.jobname ?? 'unnamed');
  if (!truthy(row.active)) {
    return {
      state: 'inactive',
      name,
      message: `cron job ${name} is inactive — the schedule is doing nothing`,
    };
  }
  const unreadable = (field, value) => ({
    state: 'unreadable-timestamp',
    name,
    message:
      `cron job ${name} has a ${field} time that will not parse ` +
      `(${String(value)}) — liveness is unknown`,
  });
  const lastRun = parseRunTime(row.last_run);
  if (lastRun.present && lastRun.at === null) return unreadable('last run', row.last_run);
  if (!lastRun.present) return { state: 'never-ran', name, lastSuccess: null };
  const lastSuccess = parseRunTime(row.last_success);
  if (lastSuccess.present && lastSuccess.at === null) {
    return unreadable('last success', row.last_success);
  }
  if (!lastSuccess.present) {
    // pg_cron writes a `running` row when a job starts. A slow first run is not
    // a failure — the retention check exempts the same state for the same
    // reason — so it is reported as unjudged until it finishes.
    if (String(row.last_status ?? '') === 'running') {
      return { state: 'first-run', name, lastSuccess: null };
    }
    return {
      state: 'never-succeeded',
      name,
      lastSuccess: null,
      message:
        `cron job ${name} has run but never succeeded — last run ` +
        `${String(row.last_status ?? 'unknown')} at ${String(row.last_run)}`,
    };
  }
  const period = cronPeriodMinutes(String(row.schedule ?? ''));
  if (period === null) {
    return {
      state: 'unreadable-schedule',
      name,
      schedule: String(row.schedule ?? ''),
      lastSuccess: lastSuccess.at,
    };
  }
  const limit = (2 * period + 15) * 60_000;
  if (limit > RETAINED_CRON_HISTORY_MS) {
    // The run that would prove this job healthy is older than the log. Passing
    // it would be a guess; failing it would be a false alarm.
    return { state: 'not-judged', name, period, lastSuccess: lastSuccess.at };
  }
  if (now - lastSuccess.at > limit) {
    return {
      state: 'stalled',
      name,
      period,
      lastSuccess: lastSuccess.at,
      message:
        `cron job ${name} has not succeeded since ${new Date(lastSuccess.at).toISOString()} ` +
        `(${formatAge(now - lastSuccess.at)}; a ${period}m schedule allows ` +
        `${formatAge(limit)}) — scheduled but not running`,
    };
  }
  return { state: 'ok', name, period, lastSuccess: lastSuccess.at };
}

/**
 * A timestamp from a run row: absent, parsed, or present-and-unreadable.
 *
 * `Date.parse` returns `NaN` for a string it cannot read, and `NaN` compares
 * false with every number — so a bad timestamp in the run log would pass a
 * `> limit` test as healthy. Null is a separate state: "the column is null" and
 * "the column says something impossible" are not the same fact.
 */
function parseRunTime(value) {
  if (!value) return { present: false, at: null };
  const at = Date.parse(String(value));
  return { present: true, at: Number.isNaN(at) ? null : at };
}

/**
 * The jobs whose liveness this check could not decide, by name.
 *
 * These are not failures, but a green line that counted them as validated would
 * claim more than the evidence supports. The runner prints the count beside the
 * invariants that came back clean.
 *
 * @param {Record<string, unknown>[]} rows
 * @param {number} [now]
 * @returns {string[]}
 */
export function unjudgedCronJobs(rows, now = Date.now()) {
  return rows
    .map((row) => classifyCronJob(row, now))
    .filter((job) =>
      ['never-ran', 'not-judged', 'unreadable-schedule', 'first-run'].includes(job.state)
    )
    .map((job) => job.name)
    .sort();
}

/** The states that are findings. The rest are reported, not passed. */
const FAILING_CRON_STATES = new Set([
  'inactive',
  'stalled',
  'never-succeeded',
  'unreadable-timestamp',
]);

/**
 * Which scheduled jobs have stopped succeeding.
 *
 * `cron.job` says a job is scheduled; only `cron.job_run_details` says it ran.
 * The rate line reads a fifteen-minute window, which is the right window for the
 * every-minute jobs and structurally blind to everything slower: an hourly or
 * daily job shows `0/15m` between runs and `0/15m` after it dies, so the one
 * number that would tell them apart is the one the window throws away.
 *
 * The comparison that works at every cadence is the last *successful* run
 * against the interval the schedule promises, with two periods and a quarter of
 * an hour of slack: one missed tick is a busy instance, not a stopped job.
 *
 * @param {Record<string, unknown>[]} rows
 * @param {number} [now]
 * @returns {string[]}
 */
export function stalledCronJobs(rows, now = Date.now()) {
  return rows
    .map((row) => classifyCronJob(row, now))
    .filter((job) => FAILING_CRON_STATES.has(job.state))
    .map((job) => job.message);
}

/**
 * The schedules the migrations install that `cron.job` no longer has.
 *
 * Separate from liveness because it answers a different question — presence,
 * not freshness — and because a row cannot report its own absence: this is the
 * only part of the check that reads the expected set rather than the run log.
 *
 * @param {Record<string, unknown>[]} rows
 * @returns {string[]}
 */
export function missingCronJobs(rows) {
  const present = new Set(rows.map((row) => String(row.jobname ?? '')));
  return MIGRATION_CRON_JOBS.filter((name) => !present.has(name)).map(
    (name) =>
      `cron job ${name} is not scheduled at all — a restore or a dashboard edit can drop it ` +
      'without any migration changing'
  );
}

/**
 * What the liveness invariant can say when it has nothing to fail.
 *
 * The names are the point. `never-ran`, `not-judged` and an unreadable schedule
 * are the three states this check cannot decide, and a green line that omitted
 * them would read as "everything is running". The report is printed on a red run
 * too (`reportAlways`): the jobs it cannot judge must not disappear behind
 * somebody else's finding.
 *
 * @param {Record<string, unknown>[]} rows
 * @param {number} [now]
 * @returns {string}
 */
export function describeCronLiveness(rows, now = Date.now()) {
  if (rows.length === 0) return 'no cron jobs were reported';
  const jobs = rows.map((row) => classifyCronJob(row, now));
  const parts = [];
  const timed = jobs.filter((job) => typeof job.lastSuccess === 'number');
  let oldest = null;
  for (const job of timed) {
    if (oldest === null || job.lastSuccess < oldest.lastSuccess) oldest = job;
  }
  if (oldest) parts.push(`oldest success ${formatAge(now - oldest.lastSuccess)} ago (${oldest.name})`);

  const neverRan = jobs
    .filter((job) => job.state === 'never-ran')
    .map((job) => job.name)
    .sort();
  if (neverRan.length > 0) {
    // Three causes, and this check cannot tell them apart: never fired, pruned
    // before it could fail, or recreated. Naming only the first would be a claim
    // the evidence does not support.
    parts.push(
      `no run in the retained history (never fired, pruned, or recreated): ${neverRan.join(', ')}`
    );
  }

  const firstRun = jobs
    .filter((job) => job.state === 'first-run')
    .map((job) => job.name)
    .sort();
  if (firstRun.length > 0) parts.push(`first run still in progress: ${firstRun.join(', ')}`);

  const notJudged = jobs
    .filter((job) => job.state === 'not-judged')
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((job) => `${job.name} (${job.period}m)`);
  if (notJudged.length > 0) {
    parts.push(
      `not judged — the answer needs more than ${RETAINED_CRON_HISTORY_MS / 86_400_000} days ` +
        `of history: ${notJudged.join(', ')}`
    );
  }

  const unreadable = jobs
    .filter((job) => job.state === 'unreadable-schedule')
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((job) => `${job.name} (${job.schedule})`);
  if (unreadable.length > 0) {
    parts.push(`schedule not readable here: ${unreadable.join(', ')}`);
  }

  return parts.length > 0 ? parts.join('; ') : 'every active schedule has run inside its window';
}

/**
 * What the scheduled jobs actually did in the last fifteen minutes.
 *
 * A cron entry is a promise; `cron.job_run_details` is the record. The
 * every-minute jobs are the largest recurring write in this database — each run
 * is a row in that table, a transaction and a WAL record, whether or not the
 * function it calls finds any work — so the run rate is the number to watch when
 * the budget is the question. Fifteen minutes, not a day: a cadence change has
 * to be visible before the next daily run, or nobody can tell whether it took.
 *
 * @param {Record<string, unknown>[]} rows
 * @param {{limit?: number}} [options]
 * @returns {string}
 */
export function summarizeCronRuns(rows, { limit = 8 } = {}) {
  const ranked = rows
    .filter((row) => row.jobname)
    .sort((a, b) => Number(b.runs_15m ?? 0) - Number(a.runs_15m ?? 0));
  if (ranked.length === 0) return 'no cron jobs are scheduled';
  const total = ranked.reduce((sum, row) => sum + Number(row.runs_15m ?? 0), 0);
  const parts = ranked
    .slice(0, limit)
    .map((row) => `${String(row.jobname)}=${Number(row.runs_15m ?? 0)}/15m`);
  const rest = ranked.length > limit ? `, +${ranked.length - limit} more` : '';
  return `${total} cron runs in the last 15 minutes — ${parts.join(', ')}${rest}`;
}

/**
 * Table write counters, worst first.
 *
 * `pg_stat_user_tables.n_tup_*` are cumulative since the statistics reset, so a
 * single run is a baseline and the difference between two runs is the rate. That
 * is why the line names the reset: a number without its window is not a
 * measurement.
 *
 * @param {Record<string, unknown>[]} rows
 * @param {{limit?: number}} [options]
 * @returns {string}
 */
export function summarizeTableWrites(rows, { limit = 5 } = {}) {
  const writes = (row) =>
    Number(row.n_tup_ins ?? 0) + Number(row.n_tup_upd ?? 0) + Number(row.n_tup_del ?? 0);
  const ranked = [...rows].sort((a, b) => writes(b) - writes(a));
  if (ranked.length === 0) return 'no table write counters were reported';
  const parts = ranked
    .slice(0, limit)
    .map(
      (row) =>
        `${String(row.relname)} ${Number(row.n_tup_ins ?? 0)} ins / ` +
        `${Number(row.n_tup_upd ?? 0)} upd / ${Number(row.n_tup_del ?? 0)} del ` +
        `(${Number(row.n_live_tup ?? 0)} rows)`
    );
  return `writes since the statistics reset — ${parts.join('; ')}`;
}

/** The `pg_stat_statements` query, parameterised by schema for the fallback. */
const hotStatementsQuery = (relation, infoRelation) => `
  WITH stat_window AS (
    SELECT greatest(
      1,
      extract(epoch FROM now() - coalesce(
        (SELECT stats_reset FROM ${infoRelation}),
        pg_postmaster_start_time()
      )) / 86400
    ) AS days
  )
  SELECT queryid::text AS queryid,
         calls,
         shared_blks_read,
         round((shared_blks_hit + shared_blks_read)::numeric / greatest(calls, 1)) AS blocks_per_call,
         round(temp_blks_written::numeric / w.days) AS temp_blocks_per_day,
         round(shared_blks_dirtied::numeric / w.days) AS dirtied_blocks_per_day,
         round(coalesce(wal_bytes, 0)::numeric / w.days) AS wal_bytes_per_day,
         round(w.days) AS window_days,
         position('"public"."' in query) > 0 AS is_public_query,
         current_setting('pg_stat_statements.track_wal', true) AS track_wal,
         left(regexp_replace(query, '[[:space:]]+', ' ', 'g'), 300) AS query_text
  FROM ${relation}, stat_window w
  WHERE dbid = (SELECT oid FROM pg_database WHERE datname = current_database())
    AND calls >= 100
    -- The table is spelled "public"."…" in every PostgREST data query and in
    -- no catalogue-introspection query. Matched on the untruncated text, in the
    -- database: a 120-column SELECT puts that token past the display cut.
    AND position('"public"."' in query) > 0
  ORDER BY greatest(
    shared_blks_dirtied + temp_blks_written,
    (shared_blks_hit + shared_blks_read) / 4
  ) DESC
  LIMIT 25;`;

/**
 * Statements whose per-call and per-day work is large enough to be the reason a disk
 * budget is draining.
 *
 * The metric is **blocks touched** (`shared_blks_hit + shared_blks_read`), not
 * blocks read. A sequential scan of a table that fits in shared buffers reads
 * nothing from disk and is still the work that shows up as CPU and as elapsed
 * time — the shape this check was written for was exactly that: a few thousand
 * rows, fully cached, scanned and sorted on every health poll. Counting only
 * `shared_blks_read` would have called that free. The message reports the disk
 * reads separately, because on a cold cache they are what the IO budget pays.
 *
 * The thresholds are per call and per day on purpose. Cumulative counters
 * (`seq_tup_read`, `shared_blks_read`, `wal_bytes`) only ever grow, so a check
 * built on them would go red once and stay red forever — and a gate that cannot
 * return to green stops being read. Dividing by the `pg_stat_statements`
 * window turns them into rates, which is what a monthly budget is spent in.
 *
 * The thresholds sit above today's measured load: the largest legitimate read is
 * the heat-map snapshot at about 4,700 blocks per call (8,599 rows, already
 * cached), and nothing spills or dirties anywhere near these numbers. A clean
 * run means "nothing new is pathological", not "the budget is fine".
 *
 * Only statements that read a project table are considered. PostgREST's own
 * schema-cache queries and Postgres's catalogue introspection cost thousands of
 * blocks per call on their own (measured: 7,858 for the type lookup) and are
 * identical on every project of this shape; they cannot be indexed away, so
 * reporting them would make the check noise that opens a daily issue.
 *
 * @param {Record<string, unknown>[]} rows
 * @param {{minCalls?: number, blocksPerCall?: number}} [thresholds]
 * @returns {string[]}
 */
export function findHotStatements(
  rows,
  {
    minCalls = 100,
    blocksPerCall = 8_000,
    tempMbPerDay = 50,
    dirtiedMbPerDay = 500,
    walMbPerDay = 500,
  } = {}
) {
  const findings = [];
  const megabytes = (blocks) => (blocks * 8) / 1024;

  for (const row of rows) {
    // One authority: the flag the query computed on the untruncated text. The
    // decider must not re-test the display cut — a 120-column SELECT puts
    // `"public"."` past it, and a fallback would silently drop exactly the wide
    // statements this check exists to find.
    if (row.is_public_query !== true) continue;
    const text = String(row.query_text ?? '');
    if (!text) continue;

    const label = `${text.trim() || '(no query text)'} —`;
    const calls = Number(row.calls ?? 0);

    if (calls >= minCalls) {
      const perCall = Number(row.blocks_per_call ?? 0);
      if (Number.isFinite(perCall) && perCall >= blocksPerCall) {
        findings.push(
          `${label} ${calls} calls, ${perCall} blocks (~${megabytes(perCall).toFixed(1)} MB) ` +
            `touched per call (${Number(row.shared_blks_read ?? 0)} read from disk in total); ` +
            'index or cache it'
        );
      }
    }

    // The Disk IO budget is spent on writes and on temp files, and neither was
    // visible in a per-call block count: a statement can look cheap per call and
    // still write a page every time it runs.
    const temp = Number(row.temp_blocks_per_day ?? 0);
    if (temp > 0 && megabytes(temp) >= tempMbPerDay) {
      findings.push(
        `${label} spills ~${megabytes(temp).toFixed(0)} MB to temporary files per day; ` +
          'the sort or hash does not fit in memory'
      );
    }
    const dirtied = Number(row.dirtied_blocks_per_day ?? 0);
    if (dirtied > 0 && megabytes(dirtied) >= dirtiedMbPerDay) {
      findings.push(
        `${label} dirties ~${megabytes(dirtied).toFixed(0)} MB of shared buffers per day; ` +
          'batch it or stop writing rows that did not change'
      );
    }
    const walBytes = Number(row.wal_bytes_per_day ?? 0);
    if (walBytes > 0 && walBytes / 1_048_576 >= walMbPerDay) {
      findings.push(
        `${label} writes ~${(walBytes / 1_048_576).toFixed(0)} MB of WAL per day; ` +
          'batch it or stop writing rows that did not change'
      );
    }
  }
  return findings;
}

/**
 * A relation that the API cannot see, as opposed to a query that is wrong.
 *
 * Only the first may be skipped, and only for an invariant that declares it is
 * optional. A syntax error or a timeout is a fault in the check and must stop
 * the run, because a check that swallows its own bugs reports clean.
 */
const isUnavailableRelation = (e) =>
  /does not exist|42P01|permission denied|42501/i.test(String(e?.message ?? e));

/**
 * Seven invariants and two measurements. Some return only violations and
 * describe a row; the rest return facts and hand them to `decide`, because
 * their rule is a comparison between rows and belongs somewhere it can be
 * tested without a database. The IO and liveness checks decide in JS for the
 * same reason.
 *
 * The two measurements cannot fail — they print the cron run rate and the table
 * write counters — and `measure: true` keeps them out of the invariant count, so
 * the green line never claims they were validated.
 *
 * Keeping them as separate queries rather than one UNION is deliberate: a
 * failure should name the invariant, because "index hygiene is red" is a
 * different message from "a table is readable without RLS", and the person
 * reading the log is usually reading only the failing line.
 */
const CHECKS = [
  {
    name: 'RLS enabled on every public table',
    query: `
      SELECT c.relname AS table_name,
             'relrowsecurity is false' AS detail
      FROM pg_class c
      WHERE c.relnamespace = 'public'::regnamespace
        AND c.relkind = 'r'
        AND NOT c.relrowsecurity
      ORDER BY 1;`,
    describe: (r) => `${r.table_name}: ${r.detail}`,
  },
  {
    name: 'no duplicate or prefix-covered indexes',
    // The query returns facts and the comparison happens in JS. Expressed as a
    // SQL self-join, the pair had to be handed to the predicate in one
    // orientation, and the prefix test is asymmetric — so the answer depended
    // on which index name sorted first, and half of all name orderings hid the
    // duplicate.
    query: `
      SELECT c.relname AS table_name,
             i.indexrelid::regclass::text AS index_name,
             i.indisunique AS is_unique,
             i.indkey::text AS column_key
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indrelid
      WHERE i.indisvalid
        AND i.indpred IS NULL
        AND i.indexprs IS NULL
        AND c.relnamespace = 'public'::regnamespace
        AND c.relkind = 'r'
      ORDER BY 1, 2;`,
    decide: findRedundantIndexes,
  },
  {
    name: 'every foreign key has a leading index',
    query: `
      SELECT c.conrelid::regclass::text AS table_name,
             string_agg(a.attname, ', ' ORDER BY a.attnum) AS columns,
             c.conname AS constraint_name
      FROM pg_constraint c
      JOIN pg_attribute a
        ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
      WHERE c.contype = 'f'
        AND c.connamespace = 'public'::regnamespace
        AND NOT EXISTS (
          SELECT 1 FROM pg_index i
          WHERE i.indrelid = c.conrelid AND i.indkey[0] = c.conkey[1]
        )
      GROUP BY c.conrelid::regclass::text, c.conname
      ORDER BY 1;`,
    describe: (r) => `${r.table_name}(${r.columns}) — ${r.constraint_name}`,
  },
  {
    name: 'no grant to a public role that row-level security cannot govern',
    // Per-grant facts, one row per table/role/privilege, because the decision
    // depends on the privilege *and* on whether the table has policies — and
    // the previous query made the policy count a filter, which excluded exactly
    // the tables where an ungoverned grant survives.
    query: `
      SELECT c.relname AS table_name,
             r.rolname AS role_name,
             p.privilege_type AS privilege,
             EXISTS (SELECT 1 FROM pg_policy pol WHERE pol.polrelid = c.oid) AS has_policy
      FROM pg_class c
      CROSS JOIN LATERAL aclexplode(c.relacl) p
      JOIN pg_roles r ON r.oid = p.grantee
      WHERE c.relnamespace = 'public'::regnamespace
        AND c.relkind = 'r'
        AND r.rolname IN ('anon', 'authenticated')
      ORDER BY 1, 2, 3;`,
    decide: findUngovernedGrants,
  },
  {
    name: 'the disk-IO retention job runs, succeeds, and is taking effect',
    // Existence is not the property that matters. A job that is scheduled but
    // failing keeps the table growing while the schedule looks right, and the
    // job deliberately swallows an `insufficient_privilege` on pg_cron's own
    // history — so the only honest check is the effect: the last run's status
    // and how far back the run log still reaches.
    query: `
      SELECT
        (SELECT j.active FROM cron.job j WHERE j.jobname = 'prune-ice-operational-logs') AS active,
        (SELECT d.status FROM cron.job_run_details d
           JOIN cron.job j ON j.jobid = d.jobid
          WHERE j.jobname = 'prune-ice-operational-logs'
          ORDER BY d.start_time DESC LIMIT 1) AS last_status,
        (SELECT d.start_time FROM cron.job_run_details d
           JOIN cron.job j ON j.jobid = d.jobid
          WHERE j.jobname = 'prune-ice-operational-logs'
              ORDER BY d.start_time DESC LIMIT 1) AS last_start,
        (SELECT min(d.start_time) FROM cron.job_run_details d) AS oldest_run;`,
    decide: retentionFindings,
    report: (rows) => {
      const row = rows[0] ?? {};
      return row.last_status
        ? `last run ${String(row.last_status)} at ${String(row.last_start)}`
        : 'no recorded run yet — the schedule has not executed; any pruning so far came from ' +
            'an install-time run of the same statement';
    },
  },
  {
    name: 'no scheduled job is inactive or has stopped succeeding',
    // The rate measurement below answers a different question. Fifteen minutes
    // is the right window for the every-minute jobs and structurally blind to
    // everything slower: an hourly or daily job shows the same `0/15m` between
    // runs and after it dies. The last success against the schedule's own
    // interval holds at every cadence, which makes this the one check that
    // fails when a schedule silently stops.
    query: `
      SELECT j.jobname,
             j.schedule,
             j.active,
             max(d.start_time) AS last_run,
             max(d.start_time) FILTER (WHERE d.status = 'succeeded') AS last_success,
             (array_agg(d.status ORDER BY d.start_time DESC))[1] AS last_status
      FROM cron.job j
      LEFT JOIN cron.job_run_details d ON d.jobid = j.jobid
      GROUP BY 1, 2, 3
      ORDER BY 1;`,
    decide: (rows) => [...missingCronJobs(rows), ...stalledCronJobs(rows)],
    // Printed even when this check (or another) is red: the jobs it cannot
    // judge — never run, unreadable schedule, outside the retained history —
    // must not disappear behind somebody else's finding.
    report: describeCronLiveness,
    reportAlways: true,
    partial: unjudgedCronJobs,
  },
  {
    name: 'the scheduled jobs run at a measured rate',
    // A job that is scheduled is not a job that runs, and a job that runs every
    // minute is a write consumer even when the queue is empty. Neither fact is
    // visible in `cron.job`: this reads the run log.
    query: `
      SELECT j.jobname,
             count(*) FILTER (WHERE d.start_time > now() - interval '15 minutes') AS runs_15m,
             max(d.start_time) AS last_run
      FROM cron.job j
      LEFT JOIN cron.job_run_details d ON d.jobid = j.jobid
      GROUP BY 1
      ORDER BY 2 DESC, 1;`,
    decide: () => [],
    // A measurement, not an invariant: it has no pass/fail, so it must not be
    // counted as one of the invariants that came back clean.
    measure: true,
    report: summarizeCronRuns,
  },
  {
    name: 'table write counters are measured',
    // Every write on this project ultimately dirties a page someone pays for.
    // These counters make the writer rank visible in the same log as the cron
    // rate, so a cadence change can be read as a before/after instead of argued.
    query: `
      SELECT relname, n_tup_ins, n_tup_upd, n_tup_del, n_live_tup
      FROM pg_stat_user_tables
      WHERE schemaname = 'public'
      ORDER BY (n_tup_ins + n_tup_upd + n_tup_del) DESC
      LIMIT 20;`,
    decide: () => [],
    measure: true,
    report: summarizeTableWrites,
  },
  {
    name: 'no statement spends an outsized amount of buffer, temp-file or WAL work',
    query: hotStatementsQuery('pg_stat_statements', 'pg_stat_statements_info'),
    // Supabase installs the extension in `extensions`; `search_path` decides
    // whether the unqualified name resolves. Trying both is not a fallback for
    // a wrong query — it is the same query against the two places the view can
    // live.
    queryAlternates: [
      hotStatementsQuery('extensions.pg_stat_statements', 'extensions.pg_stat_statements_info'),
    ],
    optionalWhenMissing: true,
    decide: findHotStatements,
    // A green run that prints nothing proves only that nothing tripped, and the
    // one thing this gate exists to answer — is the budget being spent — needs a
    // number in the log. `track_wal=off` is the default, and in that state the
    // WAL branch can never fire; saying so turns a silent blind spot into a
    // sentence.
    report: (rows) => {
      const top = rows[0];
      if (!top) return 'no statement over a public table was reported — the ranking is empty';
      const mb = (blocks) => ((Number(blocks ?? 0) * 8) / 1024).toFixed(0);
      const track = String(top.track_wal ?? '');
      const worst = rows
        .slice(0, 3)
        .map(
          (row, index) =>
            `(${index + 1}) ${Number(row.calls ?? 0)} calls, ` +
            `${Number(row.blocks_per_call ?? 0)} blocks/call, ` +
            `${mb(row.dirtied_blocks_per_day)} MB dirtied/day, ` +
            `${mb(row.temp_blocks_per_day)} MB temp/day, ` +
            `${(Number(row.wal_bytes_per_day ?? 0) / 1_048_576).toFixed(0)} MB WAL/day — ` +
            `${String(row.query_text ?? '').slice(0, 90)}`
        )
        .join('; ');
      return (
        `${worst} over ${Number(top.window_days ?? 0)} day(s); ` +
        `track_wal=${track || 'unknown'}${track === 'off' ? ' (WAL not measured)' : ''}`
      );
    },
  },
];

/**
 * @param {Record<string, string | undefined>} [env]
 *   Partial-record annotation is load-bearing: an unannotated `env = Bun.env`
 *   infers `ProcessEnv`, which requires `NODE_ENV` and so rejects any caller
 *   passing only the keys this reads.
 * @returns {Promise<number>} process exit code
 */
export async function main(env = Bun.env) {
  const ref = env.SUPABASE_PROJECT_REF ?? '';
  const token = env.SUPABASE_ACCESS_TOKEN ?? '';

  if (!ref || !token) {
    error('SUPABASE_PROJECT_REF / SUPABASE_ACCESS_TOKEN are not set — schema hygiene not checked.');
    error('This is a configuration fault on our side, not evidence about the schema.');
    return 1;
  }

  const creds = { ref, token };
  // Boot check first: it separates "auth/network is broken" from "the schema has
  // findings", which are the same exit code but not the same problem.
  try {
    await api('SELECT 1 AS ok;', creds);
  } catch (e) {
    error(`Management API unreachable: ${String(e?.message ?? e).slice(0, 300)}`);
    error('The check did not run. This is NOT evidence about the schema.');
    return 1;
  }

  /** @type {{check: string, message: string}[]} */
  const findings = [];
  /** Rows an invariant could not decide. Named by the check's own `partial`. */
  const unjudged = [];
  let skipped = 0;

  for (const check of CHECKS) {
    let rows;
    let lastError;
    for (const query of [check.query, ...(check.queryAlternates ?? [])]) {
      try {
        rows = await api(query, creds);
        lastError = undefined;
        break;
      } catch (e) {
        lastError = e;
        // Only an unavailable relation moves on to the alternate; a syntax error
        // or a timeout must stop the run.
        if (!isUnavailableRelation(e)) break;
      }
    }
    if (lastError) {
      const detail = String(lastError?.message ?? lastError).slice(0, 300);
      if (check.optionalWhenMissing && isUnavailableRelation(lastError)) {
        skipped += 1;
        notice(`${check.name}: SKIPPED — ${detail}`);
        continue;
      }
      error(`Could not evaluate "${check.name}": ${detail}`);
      error('The check did not run. This is NOT evidence about the schema.');
      return 1;
    }
    const messages = check.decide ? check.decide(rows) : rows.map((row) => check.describe(row));
    for (const message of messages) findings.push({ check: check.name, message });
    if (check.partial) unjudged.push(...check.partial(rows));
    if (check.report && (messages.length === 0 || check.reportAlways)) {
      const line = check.report(rows);
      if (line) notice(`${check.name}: ${line}`);
    }
  }

  // A check that cannot fail is a measurement, not a passing invariant. Counting
  // it as one would let the green line claim the cron cadence and the write rate
  // were validated when they were only printed.
  const invariants = CHECKS.filter((check) => !check.measure).length;
  const measurements = CHECKS.length - invariants;
  const evaluated = invariants - skipped;
  const reported = measurements > 0 ? ` (plus ${measurements} measurements above)` : '';
  // A clean invariant that could not decide some of its rows is not the same as
  // one that decided them all. The count belongs on the green line, not only in
  // the check's own notice, or the summary claims more than the run earned.
  const partially =
    unjudged.length > 0
      ? ` ${unjudged.length} row(s) were not judged (see the notice above).`
      : '';

  if (findings.length > 0) {
    for (const f of findings) error(`${f.check}: ${f.message}`);
    error(
      `${findings.length} schema hygiene finding(s) across ${evaluated} of ${invariants} ` +
        'invariants. Each is a question, not a verdict — read the definitions before dropping ' +
        `or revoking anything.${partially}`
    );
    return 1;
  }

  notice(
    `Schema hygiene clean across ${evaluated} of ${invariants} invariants on project ${ref}.` +
      reported +
      partially +
      (skipped > 0
        ? ` ${skipped} skipped (see the notices above) — a skipped invariant is not a passed one.`
        : '')
  );
  return 0;
}

// Auto-run only when invoked directly — importing this from a test must not
// execute a query against the hosted project. `main` is exported so its
// decision table (configuration fault vs. finding vs. clean) can be pinned.
if (process.argv[1]?.endsWith('check-schema-hygiene.mjs')) {
  process.exit(await main());
}
