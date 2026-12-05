-- Provider cooldowns and a "deferred" run outcome.
--
-- The edge intake screens every candidate through `ice-source-refine`, which
-- tries the primary AI provider and then the fallback. When both answer 429 the
-- candidate is rotated (correctly — a provider fault is not the page's fault),
-- but the next run five minutes later asks the same two providers again for the
-- next nine candidates. In the 2026-12 outage that was eighteen rejected calls
-- every five minutes for hours: quota spent to learn what the previous run
-- already knew, and a run recorded as `failed` each time.
--
-- The fix is state, not a longer timeout. A 429 (or a quota refusal) records a
-- cooldown here; the refine function skips a provider whose row is still in the
-- future without issuing a request, and the intake defers the whole batch while
-- every provider is cooling instead of consuming candidates. The state is in
-- Postgres because each cron tick is a fresh edge isolate — an in-process timer
-- would expire with the invocation that set it.
--
-- Three row names are meaningful:
--   * `primary` / `fallback` — one provider each, written where the call is made.
--   * `all` — written only when the whole fallback chain was throttled, and the
--     one row `ice-scan` reads before spending a batch. It exists so the batch
--     gate does not have to know which provider keys are configured.
--
-- `deferred` is a fourth completed status on `ice_scan_runs`, distinct from
-- `ok`, `degraded`, `failed` and `skipped`. A deferred run did no work on
-- purpose; counting it as `failed` is what turned a provider quota into a wall
-- of red runs, and counting it as `ok` would hide the backlog. The health views
-- treat it as finished (the scheduler is running) and expose the cooldown
-- separately, so freshness and throttling are two facts rather than one.

create table if not exists public.ice_provider_cooldowns (
  provider text primary key check (provider ~ '^[a-z][a-z0-9-]{0,30}$'),
  failures integer not null default 1 check (failures >= 1),
  kind text not null default 'rate-limit' check (kind in ('rate-limit', 'quota')),
  reason text not null default '',
  until timestamptz not null,
  updated_at timestamptz not null default now()
);

create index if not exists ice_provider_cooldowns_until_idx
  on public.ice_provider_cooldowns (until);

alter table public.ice_provider_cooldowns enable row level security;
revoke all on table public.ice_provider_cooldowns from anon, authenticated;
grant select, insert, update, delete on table public.ice_provider_cooldowns to service_role;

comment on table public.ice_provider_cooldowns is
  'Per-provider AI cooldown written by ice-source-refine on 429/quota refusal. Service-role only.';

-- The status check was created inline, so its generated name is stable.
alter table public.ice_scan_runs
  drop constraint if exists ice_scan_runs_status_check;
alter table public.ice_scan_runs
  add constraint ice_scan_runs_status_check
  check (status in ('running', 'ok', 'degraded', 'deferred', 'failed', 'skipped'));

-- Adding columns to an existing view is allowed; renaming or reordering is not,
-- so the original nine stay exactly where they were and the new ones follow.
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
  (select max(c.until)
     from public.ice_provider_cooldowns c
    where c.until > now()) as provider_throttled_until,
  (select c.kind
     from public.ice_provider_cooldowns c
    where c.until > now()
    order by c.until desc
    limit 1) as provider_throttle_kind,
  (select c.reason
     from public.ice_provider_cooldowns c
    where c.until > now()
    order by c.until desc
    limit 1) as provider_throttle_reason,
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
  'ICE scan freshness, backlog, evidence counts and active provider cooldowns. Service-role only.';

-- `/api/health` reads this view, so the same throttle facts are visible to the
-- uptime monitor instead of only to the watchdog that reads `ice_scan_health`.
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
  (select max(c.until)
     from public.ice_provider_cooldowns c
    where c.until > now()) as provider_throttled_until,
  (select c.kind
     from public.ice_provider_cooldowns c
    where c.until > now()
    order by c.until desc
    limit 1) as provider_throttle_kind,
  (select c.reason
     from public.ice_provider_cooldowns c
    where c.until > now()
    order by c.until desc
    limit 1) as provider_throttle_reason
from crawl, scan;

revoke all on public.ice_crawl_health from public, anon, authenticated;
grant select on public.ice_crawl_health to service_role;
