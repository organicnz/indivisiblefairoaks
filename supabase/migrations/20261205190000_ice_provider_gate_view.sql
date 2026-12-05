-- One owner for the batch gate.
--
-- `provider_throttled_until/kind/reason` was derived twice: once in
-- `ice_scan_health` and once in `ice_crawl_health`, each with its own copy of
-- the `provider = 'all' and until > now()` rule. They agree today, and that is
-- exactly the problem — the next correction has two places to miss, and the
-- two views would then disagree about whether the intake is deferred while
-- `/api/health` and the watchdog read different answers.
--
-- The gate is now one view. It answers "is the batch closed, until when, and
-- why" from the single `all` row; the two health views select those three
-- fields from it. The per-provider rows remain in `provider_cooldowns` for the
-- detail (which account is cooling while the other serves).
--
-- Additive and re-creatable: no table is touched, no column is added or
-- reordered in either health view, so an existing reader sees the same shape.

create or replace view public.ice_provider_gate as
select
  c.until,
  c.kind,
  c.reason
from public.ice_provider_cooldowns c
where c.provider = 'all'
  and c.until > now();

revoke all on public.ice_provider_gate from public, anon, authenticated;
grant select on public.ice_provider_gate to service_role;

comment on view public.ice_provider_gate is
  'The ICE batch gate: the active provider = all cooldown row, or no row when the intake may spend. Service-role only.';

-- Same columns, same order. Only the three gate expressions changed.
create or replace view public.ice_scan_health as
select
  (select max(r.finished_at)
     from public.ice_scan_runs r
    where r.status in ('ok', 'degraded', 'deferred')) as last_finished_at,
  (select max(r.finished_at)
     from public.ice_scan_runs r
    where r.job in ('discover', 'both')
      and r.status in ('ok', 'degraded', 'deferred')) as last_discovery_at,
  (select max(r.finished_at)
     from public.ice_scan_runs r
    where r.job in ('intake', 'both')
      and r.status in ('ok', 'degraded', 'deferred')) as last_intake_at,
  (select count(*)
     from public.ice_crawl_discoveries d
    where d.status = 'pending') as pending_discoveries,
  (select count(*)
     from public.ice_source_reports s
    where s.provenance = 'discovery'
      and s.rights_status = 'unconfirmed') as unconfirmed_reports,
  (select count(*)
     from public.ice_crawl_page_images i) as evidence_images,
  (select max(i.created_at)
     from public.ice_crawl_page_images i) as last_image_at,
  (select max(r.started_at)
     from public.ice_scan_runs r
    where r.status = 'failed') as last_failed_at,
  now() as checked_at,
  (select max(r.finished_at)
     from public.ice_scan_runs r
    where r.status = 'deferred') as last_deferred_at,
  (select count(*)
     from public.ice_scan_runs r
    where r.status = 'deferred'
      and r.started_at > now() - interval '24 hours') as deferred_runs_24h,
  (select g.until from public.ice_provider_gate g) as provider_throttled_until,
  (select g.kind from public.ice_provider_gate g) as provider_throttle_kind,
  (select g.reason from public.ice_provider_gate g) as provider_throttle_reason,
  coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'provider', c.provider,
               'kind', c.kind,
               'until', c.until,
               'reason', c.reason,
               'failures', c.failures
             )
             order by c.until desc
           )
      from public.ice_provider_cooldowns c
     where c.until > now()
  ), '[]'::jsonb) as provider_cooldowns;

revoke all on public.ice_scan_health from public, anon, authenticated;
grant select on public.ice_scan_health to service_role;

comment on view public.ice_scan_health is
  'ICE scan freshness, backlog, evidence counts, the batch gate and per-provider cooldowns. Service-role only.';

create or replace view public.ice_crawl_health as
with crawl as (
  select
    (select max(t.finished_at)
       from public.ice_crawl_ticks t
      where t.status in ('ok', 'degraded')) as last_source_crawl_at,
    (select max(t.finished_at)
       from public.ice_crawl_ticks t) as last_source_crawl_attempt_at,
    (select t.status
       from public.ice_crawl_ticks t
      order by t.finished_at desc
      limit 1) as last_source_crawl_status,
    (select t.reports
       from public.ice_crawl_ticks t
      order by t.finished_at desc
      limit 1) as last_source_crawl_reports
),
scan as (
  select
    (select max(r.finished_at)
       from public.ice_scan_runs r
      where r.job in ('discover', 'both')
        and r.status in ('ok', 'degraded', 'deferred')) as last_discovery_at,
    (select max(r.finished_at)
       from public.ice_scan_runs r
      where r.status in ('ok', 'degraded', 'deferred')) as last_scan_at
)
select
  crawl.last_source_crawl_at,
  crawl.last_source_crawl_attempt_at,
  crawl.last_source_crawl_status,
  crawl.last_source_crawl_reports,
  scan.last_discovery_at,
  scan.last_scan_at,
  coalesce((
    select jsonb_agg(
             jsonb_build_object(
               'kind', a.kind,
               'severity', a.severity,
               'message', a.message,
               'last_seen_at', a.last_seen_at
             )
             order by a.last_seen_at desc
           )
      from public.ice_operational_alerts a
     where a.resolved_at is null
  ), '[]'::jsonb) as active_alerts,
  (select count(*)
     from public.ice_operational_alerts a
    where a.resolved_at is null) as active_alert_count,
  now() as checked_at,
  (select g.until from public.ice_provider_gate g) as provider_throttled_until,
  (select g.kind from public.ice_provider_gate g) as provider_throttle_kind,
  (select g.reason from public.ice_provider_gate g) as provider_throttle_reason
from crawl, scan;

revoke all on public.ice_crawl_health from public, anon, authenticated;
grant select on public.ice_crawl_health to service_role;

notify pgrst, 'reload schema';
