-- The Disk IO budget is spent on writes. Measured on 2026-12-05, the recurring
-- writers with an avoidable cost were the audit-outbox cron and the Mobilize
-- sync (the third, the crawler's page state, is left alone — its numbers are
-- recorded in AGENTS.md because it is crawl behaviour, not a budget bug).
--
-- 1. `deliver-admin-audit-outbox` ran every minute. Measured: 15 runs per 15
--    minutes against an outbox holding **zero rows** (count(*) = 0). Every run
--    is a row in `cron.job_run_details`, a transaction and a WAL record whether
--    or not there is work, so the cadence cost 1,440 transactions a day against
--    an empty queue; five minutes costs 288. The queue is a retry path for
--    low-volume admin audit writes — the row is already durable in
--    `admin_audit_outbox` — so five minutes adds no delivery latency a person
--    can observe, and the exponential backoff inside the function is unchanged.
--
--    `cron.schedule` upserts on job_name, so this replaces the job in place.
select cron.schedule(
  'deliver-admin-audit-outbox',
  '*/5 * * * *',
  $job$select public.deliver_admin_audit_outbox(100);$job$
);

-- 2. Retention was installed on 2026-12-05, after the day's 04:23 window, so
--    nothing had pruned yet: the three rows stuck at `status = 'running'` since
--    2026-11-29/30 and 12-02 were still there. Applying the job's own delete
--    once at install bounds the tables now and leaves the first scheduled run as
--    the ongoing mechanism rather than the first proof. The predicates are
--    identical to `prune-ice-operational-logs`, including the running-row rule
--    and the tolerance for a restore that leaves `cron.job_run_details` owned by
--    another role.
do $$
begin
  delete from public.ice_scan_runs
   where finished_at < now() - interval '30 days'
      or (status = 'running' and started_at < now() - interval '1 day');
  delete from public.ice_crawl_ticks where finished_at < now() - interval '90 days';
  begin
    delete from cron.job_run_details where end_time < now() - interval '7 days';
  exception when insufficient_privilege then
    raise notice '20261205140000: no privilege on cron.job_run_details';
  end;
end
$$;
