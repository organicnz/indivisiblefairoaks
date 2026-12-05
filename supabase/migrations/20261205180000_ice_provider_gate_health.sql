-- Report the batch gate, not the slowest provider.
--
-- `provider_throttled_*` was computed as the maximum over every active
-- `ice_provider_cooldowns` row. That is the wrong question: the intake is
-- deferred only while the `all` row is active, and a single provider can be
-- cooling while the other serves. With the max, a fallback that recovered and
-- started producing reports still left `crawl.status` at `degraded` and the
-- watchdog failing on the primary's quota until that cooldown expired — a
-- false alarm that would have lasted up to six hours.
--
-- The gate is the `all` row. The per-provider rows stay available in
-- `ice_scan_health.provider_cooldowns`, which is what the watchdog reads to
-- report "primary is blocked, another provider is serving" as a warning.
--
-- This is a follow-up migration rather than an edit of
-- `20261205173000_ice_provider_cooldowns.sql`: that file is already applied,
-- and a changed applied migration is a checksum mismatch, not a fix.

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
  (select c.until
     from public.ice_provider_cooldowns c
    where c.provider = 'all'
      and c.until > now()) as provider_throttled_until,
  (select c.kind
     from public.ice_provider_cooldowns c
    where c.provider = 'all'
      and c.until > now()) as provider_throttle_kind,
  (select c.reason
     from public.ice_provider_cooldowns c
    where c.provider = 'all'
      and c.until > now()) as provider_throttle_reason,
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
  (select c.until
     from public.ice_provider_cooldowns c
    where c.provider = 'all'
      and c.until > now()) as provider_throttled_until,
  (select c.kind
     from public.ice_provider_cooldowns c
    where c.provider = 'all'
      and c.until > now()) as provider_throttle_kind,
  (select c.reason
     from public.ice_provider_cooldowns c
    where c.provider = 'all'
      and c.until > now()) as provider_throttle_reason
from crawl, scan;

revoke all on public.ice_crawl_health from public, anon, authenticated;
grant select on public.ice_crawl_health to service_role;
