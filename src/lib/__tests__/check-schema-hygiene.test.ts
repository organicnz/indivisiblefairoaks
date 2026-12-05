// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  main as checkSchemaHygiene,
  classifyCronJob,
  cronPeriodMinutes,
  describeCronLiveness,
  findHotStatements,
  findRedundantIndexes,
  findUngovernedGrants,
  missingCronJobs,
  retentionFindings,
  stalledCronJobs,
  summarizeCronRuns,
  summarizeTableWrites,
  unjudgedCronJobs,
} from '../../../scripts/check-schema-hygiene.mjs';

/**
 * The schema hygiene gate's decision table.
 *
 * The gate exists because four separate audits each re-derived the same
 * catalogue queries by hand. That makes its *correctness* the whole point: a
 * check that reports clean while measuring nothing is worse than no check, since
 * it retires the vigilance that would otherwise have caught the problem. The
 * `AGENTS.md` record of `no-node-runtime --all` — a flag the tool did not
 * understand, treated as a filename, exiting 0 — is the exact failure this file
 * is written against.
 *
 * Three outcomes, and they must never collapse into one another:
 *
 *   clean     → exit 0, and the notice says what was checked
 *   findings  → exit 1, naming the table and the index/constraint involved
 *   cannot run→ exit 1, saying so in those words rather than implying clean
 *
 * The remote path is exercised with a stubbed `fetch`, so proving the decision
 * table needs no credential and no live project.
 */

/** A complete credential, or a partial one, as the case demands. */
function env(over: Record<string, string | undefined> = {}) {
  return {
    SUPABASE_PROJECT_REF: 'ref_test',
    SUPABASE_ACCESS_TOKEN: 'tok_test',
    ...over,
  };
}

function captureOutput() {
  const lines: string[] = [];
  vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    lines.push(args.join(' '));
  });
  return {
    all: () => lines.join('\n'),
    restore: () => vi.restoreAllMocks(),
  };
}

/**
 * Rows per invariant, keyed by a fragment unique to each query.
 *
 * Keying on the query text rather than call order is deliberate: the order of
 * `CHECKS` is an implementation detail, and a test that depended on it would
 * break the moment someone added an invariant — which is the change most likely
 * to happen.
 */
/** One `cron.job` row as the liveness query returns it, healthy unless overridden. */
function cronRow(jobname: string, over: Record<string, unknown> = {}) {
  const now = new Date().toISOString();
  return {
    jobname,
    schedule: '*/5 * * * *',
    active: true,
    last_run: now,
    last_success: now,
    last_status: 'succeeded',
    ...over,
  };
}

function stubApi(rowsByFragment: Record<string, unknown[]>, bootOk = true) {
  const now = new Date().toISOString();
  const withDefaults: Record<string, unknown[]> = {
    // The retention job exists on a healthy project. A test that wants it missing
    // passes an empty array for this fragment explicitly.
    'prune-ice-operational-logs': [
      {
        active: true,
        last_status: 'succeeded',
        last_start: now,
        oldest_run: now,
      },
    ],
    // The four jobs the migrations install exist on a healthy project, so the
    // liveness invariant does not report them missing in every unrelated test.
    // A test that wants one absent overrides this fragment explicitly.
    'FILTER (WHERE d.status': [
      cronRow('deliver-admin-audit-outbox'),
      cronRow('prune-error-reports', { schedule: '23 4 * * *' }),
      cronRow('prune-search-rate-limit', { schedule: '0 4 * * *' }),
      cronRow('sync-mobilize-events', { schedule: '*/30 * * * *' }),
    ],
    ...rowsByFragment,
  };
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(async (_url: string, init: { body: string }) => {
      if (!bootOk) return { ok: false, status: 500, text: async () => 'boom' };
      const { query } = JSON.parse(init.body) as { query: string };
      if (query.includes('AS ok'))
        return { ok: true, text: async () => JSON.stringify([{ ok: 1 }]) };
      for (const [fragment, rows] of Object.entries(withDefaults)) {
        if (query.includes(fragment)) return { ok: true, text: async () => JSON.stringify(rows) };
      }
      return { ok: true, text: async () => '[]' };
    })
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('check-schema-hygiene: clean schema', () => {
  it('exits 0 and states the invariants it evaluated', async () => {
    stubApi({});
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    expect(out.all()).toMatch(/Schema hygiene clean/);
    expect(out.all()).not.toMatch(/::error::/);
    out.restore();
    expect(exit).toBe(0);
  });
});

describe('check-schema-hygiene: findings', () => {
  it('fails and names both indexes when one duplicates another', async () => {
    stubApi({
      indisunique: [
        {
          table_name: 'products',
          index_name: 'idx_dup_slug',
          column_key: '1',
          is_unique: false,
        },
        {
          table_name: 'products',
          index_name: 'products_slug_key',
          column_key: '1',
          is_unique: false,
        },
      ],
    });
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    const said = out.all();
    // Both names must appear: the message is a question for a human, and
    // dropping the wrong one of the pair is a silent performance regression.
    expect(said).toMatch(/idx_dup_slug/);
    expect(said).toMatch(/products_slug_key/);
    expect(said).toMatch(/::error::/);
    out.restore();
    expect(exit).toBe(1);
  });

  it('fails when a public table has RLS disabled', async () => {
    stubApi({
      relrowsecurity: [{ table_name: 'orders', detail: 'relrowsecurity is false' }],
    });
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    expect(out.all()).toMatch(/orders/);
    out.restore();
    expect(exit).toBe(1);
  });

  it('fails when a service-only table still grants a public role', async () => {
    stubApi({
      aclexplode: [
        {
          table_name: 'search_rate_limit',
          role_name: 'anon',
          privilege: 'SELECT',
          has_policy: false,
        },
        {
          table_name: 'search_rate_limit',
          role_name: 'authenticated',
          privilege: 'SELECT',
          has_policy: false,
        },
      ],
    });
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    expect(out.all()).toMatch(/search_rate_limit/);
    expect(out.all()).toMatch(/anon, authenticated/);
    out.restore();
    expect(exit).toBe(1);
  });
});

describe('check-schema-hygiene: a finding cannot depend on an index name', () => {
  it('reports the same prefix pair whichever name sorts first', () => {
    // The bug this pins: the pair was handed to the predicate in name order, and
    // the prefix test is asymmetric, so `zzz_short` beside `aaa_wide` produced no
    // finding while `aaa_short` beside `zzz_wide` did — the same schema, the same
    // defect, two different verdicts.
    const pair = (shortName: string, wideName: string) => [
      { table_name: 'orders', index_name: shortName, column_key: '1', is_unique: false },
      { table_name: 'orders', index_name: wideName, column_key: '1 2', is_unique: false },
    ];

    const sortsFirst = findRedundantIndexes(pair('aaa_short', 'zzz_wide'));
    const sortsLast = findRedundantIndexes(pair('zzz_short', 'aaa_wide'));

    expect(sortsFirst).toHaveLength(1);
    expect(sortsLast).toHaveLength(1);
    expect(sortsFirst[0]).toMatch(/aaa_short.*zzz_wide.*columns are a prefix/);
    expect(sortsLast[0]).toMatch(/zzz_short.*aaa_wide.*columns are a prefix/);

    // The wider index is never the one to drop: it serves every lookup the
    // shorter one does, so naming it would be the performance regression the
    // check exists to prevent.
    expect(sortsFirst[0]).not.toMatch(/^orders: zzz_wide/);
    expect(sortsLast[0]).not.toMatch(/^orders: aaa_wide/);
  });
});

describe('check-schema-hygiene: privileges RLS cannot govern', () => {
  it('flags a policy-bearing table that grants only TRUNCATE', () => {
    // The blind spot: the old invariant required zero policies, so the one
    // privilege set that no policy restricts was checked only on tables whose
    // grants had already been revoked. TRUNCATE is the clearest case — it
    // empties the table without consulting a policy at all.
    const truncateOnly = [
      { table_name: 'audit_log', role_name: 'anon', privilege: 'TRUNCATE', has_policy: true },
      {
        table_name: 'audit_log',
        role_name: 'authenticated',
        privilege: 'TRUNCATE',
        has_policy: true,
      },
    ];

    const findings = findUngovernedGrants(truncateOnly);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatch(/audit_log: TRUNCATE granted to anon, authenticated/);

    // The guard against over-firing: a policy-bearing table granting the four
    // row-governed privileges is the normal, correct shape — every readable
    // table in this project looks like this, and flagging them would make the
    // check noise nobody reads.
    const governed = [
      { table_name: 'orders', role_name: 'anon', privilege: 'SELECT', has_policy: true },
      { table_name: 'orders', role_name: 'authenticated', privilege: 'INSERT', has_policy: true },
    ];
    expect(findUngovernedGrants(governed)).toEqual([]);
  });
});

describe('check-schema-hygiene: what it must never claim', () => {
  it('reports a missing credential as a configuration fault, not a clean schema', async () => {
    const out = captureOutput();

    const exit = await checkSchemaHygiene(
      env({ SUPABASE_PROJECT_REF: undefined, SUPABASE_ACCESS_TOKEN: undefined })
    );

    const said = out.all();
    expect(said).toMatch(/configuration fault on our side/);
    expect(said).not.toMatch(/Schema hygiene clean/);
    out.restore();
    expect(exit).toBe(1);
  });

  it('treats an unreachable API as "did not run", never as clean', async () => {
    stubApi({}, false);
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    expect(out.all()).toMatch(/did not run/);
    expect(out.all()).not.toMatch(/Schema hygiene clean/);
    out.restore();
    expect(exit).toBe(1);
  });

  it('treats a failed individual query as "did not run", not as that invariant passing', async () => {
    // The subtle one: a later invariant cannot be assumed clean because an
    // earlier query errored. Partial evaluation must stop the run.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init: { body: string }) => {
        const { query } = JSON.parse(init.body) as { query: string };
        if (query.includes('AS ok'))
          return { ok: true, text: async () => JSON.stringify([{ ok: 1 }]) };
        if (query.includes('contype'))
          return { ok: false, status: 400, text: async () => 'bad sql' };
        return { ok: true, text: async () => '[]' };
      })
    );
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    expect(out.all()).toMatch(/did not run/);
    expect(out.all()).not.toMatch(/Schema hygiene clean/);
    out.restore();
    expect(exit).toBe(1);
  });
});

describe('check-schema-hygiene: disk IO', () => {
  it('flags a statement that touches a lot of blocks on every call', () => {
    // The injury this check exists for: a query that scans and sorts a table on
    // every call. 9,000 blocks is ~70 MB per call at 1,500 calls — the shape
    // that spends a Disk IO budget long before anyone reads a dashboard.
    const findings = findHotStatements([
      {
        is_public_query: true,
        calls: 1500,
        blocks_per_call: 9_000,
        shared_blks_read: 12,
        query_text: 'WITH pgrst_source AS ( SELECT "public"."ice_crawl_health".* FROM ...',
      },
    ]);

    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatch(/ice_crawl_health/);
    expect(findings[0]).toMatch(/1500 calls/);
    expect(findings[0]).toMatch(/70\.3 MB/);
    // Disk reads are reported, not used as the trigger: a cached scan is work
    // even when it never leaves shared buffers.
    expect(findings[0]).toMatch(/12 read from disk in total/);
  });

  it('ignores cheap statements and one-off queries', () => {
    const findings = findHotStatements([
      {
        is_public_query: true,
        calls: 50_000,
        blocks_per_call: 2,
        query_text: 'WITH x AS (SELECT "public"."events".*)',
      },
      {
        is_public_query: true,
        calls: 3,
        blocks_per_call: 90_000,
        query_text: 'WITH x AS (SELECT "public"."events".*)',
      },
    ]);

    expect(findings).toEqual([]);
  });

  it('ignores catalogue introspection, which is the same on every project', () => {
    // Measured on this project: PostgREST's type lookup costs 7,858 blocks per
    // call and Postgres's own `information_schema.columns` 6,505. Neither can be
    // indexed away and neither says anything about this schema — flagging them
    // would open an issue every day until someone muted the gate.
    const findings = findHotStatements([
      {
        calls: 114,
        blocks_per_call: 7_858,
        query_text: 'select t.oid::int8 as id, t.typname as name from pg_type t',
      },
      {
        calls: 161,
        blocks_per_call: 9_000,
        query_text: 'SELECT c.relname FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid',
      },
    ]);

    expect(findings).toEqual([]);
  });

  it('flags per-day write work, temp spills and WAL', () => {
    // The budget is spent on writes, and none of these are visible in a per-call
    // block count: a statement can look cheap per call and still dirty a page or
    // spill a sort every time it runs.
    const rows = [
      {
        is_public_query: true,
        calls: 5_000,
        dirtied_blocks_per_day: 100_000, // ~781 MB/day
        query_text: 'WITH pgrst_source AS (SELECT "public"."events".*)',
      },
      {
        is_public_query: true,
        calls: 500,
        temp_blocks_per_day: 10_000, // ~78 MB/day
        query_text: 'WITH pgrst_source AS (SELECT "public"."ice_source_reports".*)',
      },
      {
        is_public_query: true,
        calls: 900,
        wal_bytes_per_day: 2 * 1_048_576, // 2 MB/day
        query_text: 'WITH pgrst_source AS (SELECT "public"."admin_audit_log".*)',
      },
    ];

    const findings = findHotStatements(rows);
    expect(findings.some((f) => /dirties ~781 MB/.test(f))).toBe(true);
    expect(findings.some((f) => /spills ~78 MB/.test(f))).toBe(true);
    // 2 MB/day is far below the WAL threshold: a small write is not a finding.
    expect(findings.some((f) => /MB of WAL/.test(f))).toBe(false);
  });

  it('uses the server-side flag as the only authority for the filter', () => {
    // A 120-column SELECT pushes `"public"."` past the 300-character display
    // cut, so the text cannot decide. The row below is exactly what the query
    // returns: flag true, text truncated before the token. The decider must use
    // the flag — a text fallback would drop this statement silently.
    const findings = findHotStatements([
      {
        is_public_query: true,
        calls: 150,
        blocks_per_call: 20_000,
        query_text: 'WITH pgrst_source AS (SELECT a.b, a.c, a.d /* … 300 chars of columns … */',
      },
      // The inverse: flag false with a token in the text (a fake row for a
      // catalogue query) is ignored, because the flag is the one authority.
      {
        is_public_query: false,
        calls: 500,
        blocks_per_call: 20_000,
        query_text: 'WITH pgrst_source AS (SELECT "public"."events".*)',
      },
    ]);

    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatch(/20,?000|20000/);
  });

  it('honours the thresholds it is given', () => {
    const rows = [
      {
        is_public_query: true,
        calls: 120,
        blocks_per_call: 8_100,
        query_text: 'WITH pgrst_source AS (SELECT "public"."events".*)',
      },
    ];
    expect(findHotStatements(rows)).toHaveLength(1);
    expect(findHotStatements(rows, { minCalls: 1_000 })).toEqual([]);
    expect(findHotStatements(rows, { blocksPerCall: 10_000 })).toEqual([]);
  });

  it('distinguishes the four retention states', () => {
    const day = 24 * 3_600_000;
    const now = new Date().toISOString();
    const longAgo = new Date(Date.now() - 9 * day).toISOString();
    const twoDaysAgo = new Date(Date.now() - 2 * day - 60_000).toISOString();

    expect(retentionFindings([{ active: false }])[0]).toMatch(/missing or inactive/);
    expect(
      retentionFindings([
        { active: true, last_status: 'failed', last_start: now, oldest_run: now },
      ])[0]
    ).toMatch(/failed on its last run/);
    expect(
      retentionFindings([
        { active: true, last_status: 'succeeded', last_start: twoDaysAgo, oldest_run: now },
      ])[0]
    ).toMatch(/has not run since/);
    expect(
      retentionFindings([
        { active: true, last_status: 'succeeded', last_start: now, oldest_run: longAgo },
      ])[0]
    ).toMatch(/not taking effect/);

    // The clean shape: scheduled, last run succeeded, history already pruned.
    expect(
      retentionFindings([
        { active: true, last_status: 'succeeded', last_start: now, oldest_run: now },
      ])
    ).toEqual([]);

    // Before the first run there is nothing to judge: a job installed today must
    // not make the gate red for the history it has not pruned yet.
    expect(retentionFindings([{ active: true, last_status: null, last_start: null }])).toEqual([]);
  });

  it('fails when the retention job is missing', async () => {
    stubApi({ 'prune-ice-operational-logs': [] });
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    expect(out.all()).toMatch(/prune-ice-operational-logs is missing or inactive/);
    out.restore();
    expect(exit).toBe(1);
  });

  it('reports an absent pg_stat_statements as SKIPPED, not as clean', async () => {
    // A skipped invariant must be visible and must not read as a pass. The exit
    // code stays 0 because the schema itself has no finding — the notice carries
    // the distinction.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init: { body: string }) => {
        const { query } = JSON.parse(init.body) as { query: string };
        if (query.includes('AS ok'))
          return { ok: true, text: async () => JSON.stringify([{ ok: 1 }]) };
        if (query.includes('pg_stat_statements'))
          return {
            ok: false,
            status: 400,
            text: async () => 'relation "pg_stat_statements" does not exist',
          };
        if (query.includes('prune-ice-operational-logs'))
          return {
            ok: true,
            text: async () =>
              JSON.stringify([
                { jobname: 'prune-ice-operational-logs', schedule: '23 4 * * *', active: true },
              ]),
          };
        if (query.includes('FILTER (WHERE d.status'))
          return {
            ok: true,
            text: async () =>
              JSON.stringify([
                cronRow('deliver-admin-audit-outbox'),
                cronRow('prune-error-reports', { schedule: '23 4 * * *' }),
                cronRow('prune-search-rate-limit', { schedule: '0 4 * * *' }),
                cronRow('sync-mobilize-events', { schedule: '*/30 * * * *' }),
              ]),
          };
        return { ok: true, text: async () => '[]' };
      })
    );
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    const said = out.all();
    expect(said).toMatch(/SKIPPED/);
    expect(said).toMatch(/clean across 6 of 7 invariants/);
    expect(said).toMatch(/a skipped invariant is not a passed one/);
    out.restore();
    expect(exit).toBe(0);
  });

  it('does not skip a hot-statement query that failed for another reason', async () => {
    // The distinction that matters: a missing extension is a known absence; a
    // timeout or a syntax error is a broken check, and swallowing it would make
    // the gate report clean while measuring nothing.
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (_url: string, init: { body: string }) => {
        const { query } = JSON.parse(init.body) as { query: string };
        if (query.includes('AS ok'))
          return { ok: true, text: async () => JSON.stringify([{ ok: 1 }]) };
        if (query.includes('pg_stat_statements'))
          return {
            ok: false,
            status: 400,
            text: async () => 'canceling statement due to statement timeout',
          };
        return { ok: true, text: async () => '[]' };
      })
    );
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    expect(out.all()).toMatch(/did not run/);
    expect(out.all()).not.toMatch(/Schema hygiene clean/);
    out.restore();
    expect(exit).toBe(1);
  });
});

describe('check-schema-hygiene: the IO check reports even when clean', () => {
  it('prints the worst statement and the track_wal state', async () => {
    stubApi({
      'FROM pg_stat_statements': [
        {
          is_public_query: true,
          calls: 8_388,
          blocks_per_call: 4_669,
          dirtied_blocks_per_day: 0,
          temp_blocks_per_day: 0,
          wal_bytes_per_day: 0,
          window_days: 10,
          track_wal: 'off',
          query_text: 'WITH pgrst_source AS (SELECT "public"."ice_heatmap_cities".*)',
        },
      ],
    });
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    const said = out.all();
    expect(said).toMatch(/4669 blocks\/call/);
    expect(said).toMatch(/0 MB dirtied\/day/);
    expect(said).toMatch(/track_wal=off \(WAL not measured\)/);
    out.restore();
    expect(exit).toBe(0);
  });
});

describe('schema-hygiene: the write measurement lines', () => {
  it('ranks the cron jobs by runs in the last fifteen minutes', () => {
    const line = summarizeCronRuns([
      { jobname: 'ice-scan-intake', runs_15m: 3 },
      { jobname: 'deliver-admin-audit-outbox', runs_15m: 15 },
      { jobname: 'sync-mobilize-events', runs_15m: 0 },
    ]);
    expect(line).toMatch(/^18 cron runs in the last 15 minutes/);
    expect(line).toMatch(/deliver-admin-audit-outbox=15\/15m, ice-scan-intake=3\/15m/);
    expect(line).toMatch(/sync-mobilize-events=0\/15m/);
  });

  it('says so when a job has not run at all', () => {
    const line = summarizeCronRuns([{ jobname: 'sync-mobilize-events', runs_15m: 0 }]);
    expect(line).toBe('0 cron runs in the last 15 minutes — sync-mobilize-events=0/15m');
  });

  it('ranks tables by the writes they have taken since the reset', () => {
    const line = summarizeTableWrites([
      { relname: 'events', n_tup_ins: 0, n_tup_upd: 2, n_tup_del: 0, n_live_tup: 7 },
      { relname: 'mobilize_sync_runs', n_tup_ins: 1, n_tup_upd: 3, n_tup_del: 0, n_live_tup: 4 },
    ]);
    expect(line).toMatch(/^writes since the statistics reset — mobilize_sync_runs 1 ins/);
    expect(line).toMatch(/events 0 ins \/ 2 upd \/ 0 del \(7 rows\)/);
  });
});

describe('schema-hygiene: the schedule liveness invariant', () => {
  const now = Date.parse('2026-12-05T12:00:00Z');
  const job = (over: Record<string, unknown> = {}) => ({
    jobname: 'deliver-admin-audit-outbox',
    schedule: '*/5 * * * *',
    active: true,
    last_run: '2026-12-05T11:58:00Z',
    last_success: '2026-12-05T11:58:00Z',
    last_status: 'succeeded',
    ...over,
  });

  it('reads the interval a schedule promises', () => {
    expect(cronPeriodMinutes('* * * * *')).toBe(1);
    expect(cronPeriodMinutes('*/5 * * * *')).toBe(5);
    expect(cronPeriodMinutes('*/15 * * * *')).toBe(15);
    expect(cronPeriodMinutes('0 * * * *')).toBe(60);
    expect(cronPeriodMinutes('23 4 * * *')).toBe(1_440);
    expect(cronPeriodMinutes('0 4 * * 1')).toBe(7 * 1_440);
    expect(cronPeriodMinutes('0 4 1 * *')).toBe(31 * 1_440);
    expect(cronPeriodMinutes('0 0 1 1 *')).toBe(366 * 1_440);
    // A pinned hour is a daily job whatever its minute step says.
    expect(cronPeriodMinutes('*/5 3 * * *')).toBe(1_440);
  });

  it('refuses a schedule it cannot read instead of guessing', () => {
    expect(cronPeriodMinutes('0,30 * * * *')).toBeNull();
    expect(cronPeriodMinutes('1-5 * * * *')).toBeNull();
    expect(cronPeriodMinutes('@daily')).toBeNull();
    expect(cronPeriodMinutes('* * * *')).toBeNull();
  });

  it('reads a ranged step by its longest gap, not by its step', () => {
    // The installed intake schedule: 2, 7, …, 57 then 2 past the hour, so every
    // gap is five minutes.
    expect(cronPeriodMinutes('2-59/5 * * * *')).toBe(5);
    // The same shape that stops short of the hour waits much longer across the
    // boundary, and must not be judged as a five-minute job.
    expect(cronPeriodMinutes('0-30/5 * * * *')).toBe(30);
  });

  it('fails a fast job that stopped succeeding', () => {
    const findings = stalledCronJobs(
      [job({ last_success: '2026-12-05T10:00:00Z', last_run: '2026-12-05T11:58:00Z' })],
      now
    );

    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain('deliver-admin-audit-outbox');
    expect(findings[0]).toContain('scheduled but not running');
  });

  it('gives a daily job two periods of slack, and still catches it dead', () => {
    const daily = job({
      jobname: 'prune-error-reports',
      schedule: '23 4 * * *',
      last_run: '2026-12-04T04:23:00Z',
      last_success: '2026-12-04T04:23:00Z',
    });

    // One period plus slack is a job between runs, not an outage.
    expect(stalledCronJobs([daily], Date.parse('2026-12-05T11:24:00Z'))).toEqual([]);
    // Three days is exactly the failure the fifteen-minute window cannot see:
    // the rate line reports the same `0/15m` for a healthy daily job.
    expect(stalledCronJobs([daily], Date.parse('2026-12-07T05:00:00Z'))).toHaveLength(1);
  });

  it('fails a job whose runs all fail', () => {
    const findings = stalledCronJobs([job({ last_success: null, last_status: 'failed' })], now);

    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain('never succeeded');
    expect(findings[0]).toContain('failed');
  });

  it('fails a job somebody deactivated', () => {
    expect(stalledCronJobs([job({ active: false })], now)).toHaveLength(1);
  });

  it('names a job that has never run instead of passing it', () => {
    const rows = [
      job({
        jobname: 'prune-ice-operational-logs',
        schedule: '23 4 * * *',
        last_run: null,
        last_success: null,
        last_status: null,
      }),
    ];

    expect(stalledCronJobs(rows, now)).toEqual([]);
    expect(describeCronLiveness(rows, now)).toContain(
      'no run in the retained history (never fired, pruned, or recreated): ' +
        'prune-ice-operational-logs'
    );
  });

  it('fails a job whose success time will not parse', () => {
    const findings = stalledCronJobs([job({ last_success: 'not-a-date' })], now);

    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain('last success time that will not parse');
  });

  it('fails a job whose run time will not parse', () => {
    // `Date.parse` returns NaN for a bad string, and NaN compares false with
    // every number, so this read as healthy until it was tested.
    const findings = stalledCronJobs([job({ last_run: 'bogus' })], now);

    expect(findings).toHaveLength(1);
    expect(findings[0]).toContain('last run time that will not parse');
  });

  it('counts a job it could not judge on the green line', async () => {
    // The invariant is clean, but one schedule has no retained run. A line that
    // said only `7 of 7` would claim a validation this run did not perform.
    stubApi({
      'FILTER (WHERE d.status': [
        cronRow('deliver-admin-audit-outbox'),
        cronRow('prune-error-reports', {
          schedule: '23 4 * * *',
          last_run: null,
          last_success: null,
          last_status: null,
        }),
        cronRow('prune-search-rate-limit', { schedule: '0 4 * * *' }),
        cronRow('sync-mobilize-events', { schedule: '*/30 * * * *' }),
      ],
    });
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    expect(out.all()).toMatch(/1 row\(s\) were not judged/);
    out.restore();
    expect(exit).toBe(0);
  });

  it('reports a schedule slower than the retained history as not judged', () => {
    // Two weeks and a quarter hour is longer than the seven days pg_cron keeps,
    // so this check cannot see the run that would prove the job healthy. Passing
    // it would be a guess; failing it would be a false alarm.
    const weekly = job({
      jobname: 'warm-ice-feed',
      schedule: '0 4 * * 1',
      last_run: '2026-11-01T04:00:00Z',
      last_success: '2026-11-01T04:00:00Z',
    });

    expect(stalledCronJobs([weekly], now)).toEqual([]);
    expect(describeCronLiveness([weekly], now)).toContain('not judged');
    expect(classifyCronJob(weekly, now).state).toBe('not-judged');
  });

  it('names the installed schedules that are missing entirely', () => {
    const rows = [cronRow('deliver-admin-audit-outbox'), cronRow('prune-error-reports')];

    expect(missingCronJobs(rows)).toEqual([
      expect.stringContaining('prune-search-rate-limit is not scheduled at all'),
      expect.stringContaining('sync-mobilize-events is not scheduled at all'),
    ]);
  });

  it('names the jobs it could not judge', () => {
    const rows = [
      job(),
      job({ jobname: 'prune-ice-operational-logs', last_run: null, last_success: null }),
      job({ jobname: 'weekly', schedule: '0 4 * * 1' }),
    ];

    expect(unjudgedCronJobs(rows, now)).toEqual(['prune-ice-operational-logs', 'weekly']);
  });

  it('names a schedule it cannot read rather than passing it silently', () => {
    const rows = [job({ schedule: '0,30 * * * *' })];

    expect(stalledCronJobs(rows, now)).toEqual([]);
    expect(describeCronLiveness(rows, now)).toContain('0,30 * * * *');
  });

  it('says so when no cron jobs were reported', () => {
    expect(describeCronLiveness([], now)).toBe('no cron jobs were reported');
  });

  it('fails a schedule the migrations install that is gone from cron.job', async () => {
    // A restore or a dashboard edit can drop a job without a migration
    // changing. Reading only the rows that exist would print clean over it.
    stubApi({ 'FILTER (WHERE d.status': [] });
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    const said = out.all();
    expect(said).toMatch(/prune-error-reports is not scheduled at all/);
    expect(said).toMatch(/sync-mobilize-events is not scheduled at all/);
    out.restore();
    expect(exit).toBe(1);
  });

  it('is wired through the runner, not only to its helpers', async () => {
    // A daily job whose last success is three days old: the case the
    // fifteen-minute window cannot see, driven through the same path the
    // scheduled run uses, so the query fragment, `decide`, `reportAlways` and
    // the seven-invariant count are all exercised together.
    stubApi({
      'FILTER (WHERE d.status': [
        cronRow('deliver-admin-audit-outbox'),
        cronRow('prune-error-reports', {
          schedule: '23 4 * * *',
          last_success: new Date(Date.now() - 3 * 24 * 3_600_000).toISOString(),
        }),
        cronRow('prune-search-rate-limit', { schedule: '0 4 * * *' }),
        cronRow('sync-mobilize-events', { schedule: '*/30 * * * *' }),
      ],
    });
    const out = captureOutput();

    const exit = await checkSchemaHygiene(env());

    const said = out.all();
    expect(said).toMatch(/prune-error-reports has not succeeded/);
    // The report is printed on a red run too: what the check cannot judge must
    // not vanish behind a finding.
    expect(said).toMatch(/no scheduled job is inactive or has stopped succeeding/);
    out.restore();
    expect(exit).toBe(1);
  });
});
