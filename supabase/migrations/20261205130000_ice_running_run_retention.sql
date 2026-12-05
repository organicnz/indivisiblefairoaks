-- The retention job added by 20261205120000 deletes finished rows only:
-- `where finished_at < now() - interval '30 days'`. A crashed invocation never
-- finalises its row, so `finished_at` stays null and that predicate can never be
-- true for it. Measured on 2026-12-05, `ice_scan_runs` held three such rows —
-- intake runs from 2026-11-29, 11-30 and 12-02, all `status = 'running'` — that
-- no amount of waiting would remove.
--
-- A run that has been `running` for more than a day is not running: the edge
-- function's lease is minutes, and the row is the residue of a crash. Its
-- `started_at` is the only timestamp it has, so that is what the predicate uses.
--
-- `cron.schedule` upserts on job_name, so this replaces the job in place rather
-- than adding a second one. The rest of the body is unchanged, including the
-- deliberate tolerance for a restore that leaves `cron.job_run_details` owned by
-- another role.
select cron.schedule(
  'prune-ice-operational-logs',
  '23 4 * * *',
  $retention$
  do $$
  begin
    delete from public.ice_scan_runs
     where finished_at < now() - interval '30 days'
        or (status = 'running' and started_at < now() - interval '1 day');
    delete from public.ice_crawl_ticks where finished_at < now() - interval '90 days';
    begin
      delete from cron.job_run_details where end_time < now() - interval '7 days';
    exception when insufficient_privilege then
      raise notice 'prune-ice-operational-logs: no privilege on cron.job_run_details';
    end;
  end
  $$;
  $retention$
);
