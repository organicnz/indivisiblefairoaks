-- The hosted project depleted its Disk IO budget on 2026-12-05. Two causes here
-- are structural rather than volume: the request-path health view scanned and
-- sorted two tables on every call, and both tables grow without bound.
--
-- Measured before this migration: `ice_crawl_health` — read on every
-- `/api/health` request, uncached by design — took a median **173 ms** over
-- twelve calls (min 132, max 368). Its seven scalar subqueries are:
--
--   max(finished_at) where status in ('ok','degraded')      served by the existing partial index
--   max(finished_at)                                        no index: seq scan + sort
--   order by finished_at desc limit 1  (status)              no index: seq scan + sort
--   order by finished_at desc limit 1  (reports)             no index: seq scan + sort
--   max(finished_at) where status in ('ok','degraded')       no index: seq scan
--   max(finished_at) where job in (…) and status in (…)      leading column is job; a time-ordered partial index answers it directly
--   jsonb_agg + count over the alerts view (4 rows)          unchanged
--
-- The indexes below serve those predicates directly. They are additive: no query
-- changes shape, and every reader — the route, the watchdog script and the edge
-- function — benefits without a deploy.
create index if not exists ice_crawl_ticks_finished_idx
  on public.ice_crawl_ticks (finished_at desc);

-- Partial, and that is the point: nearly every run succeeds, so this index is
-- small and its last entry is the answer — no heap fetch to test `status`.
create index if not exists ice_scan_runs_finished_ok_idx
  on public.ice_scan_runs (finished_at desc)
  where status in ('ok', 'degraded');

comment on index public.ice_crawl_ticks_finished_idx is
  'Serves ice_crawl_health''s unfiltered max(finished_at) and latest-row subqueries.';

comment on index public.ice_scan_runs_finished_ok_idx is
  'Serves ice_crawl_health''s last successful scan and discovery subqueries without heap fetches.';

-- Statistics for the new indexes, so the first health read after this migration
-- already plans index scans instead of waiting for autovacuum to analyze.
analyze public.ice_crawl_ticks;
analyze public.ice_scan_runs;

-- Retention. `ice_scan_runs` and `ice_crawl_ticks` are append-only operational
-- logs whose every reader wants only the latest row, and `cron.job_run_details`
-- is pg_cron's own history, which nothing prunes: the five scheduled ICE jobs
-- alone append roughly 2,300 rows a day, and `ice_cron_health` filters it by
-- `start_time` on every watchdog run. Unbounded, those tables turn each read
-- into a growing scan — the indexes above make a read cheap today, and this job
-- keeps it cheap next year.
--
-- 30 days for scan runs, 90 for crawl ticks (the coarser audit trail), and
-- 7 days for pg_cron — the same seven-day window `ice_cron_health` already
-- queries. Deleting a run's rows does not touch the health view's answer: it
-- only ever reports the newest.
select cron.schedule(
  'prune-ice-operational-logs',
  '23 4 * * *',
  $retention$
  do $$
  begin
    delete from public.ice_scan_runs where finished_at < now() - interval '30 days';
    delete from public.ice_crawl_ticks where finished_at < now() - interval '90 days';
    -- pg_cron's table is owned by the extension owner; the migration role owns
    -- it on this project, and if a future restore changes that the retention of
    -- the other two tables must not fail with it.
    begin
      delete from cron.job_run_details where end_time < now() - interval '7 days';
    exception when insufficient_privilege then
      raise notice 'prune-ice-operational-logs: no privilege on cron.job_run_details';
    end;
  end
  $$;
  $retention$
);
