-- The watchdog's own liveness.
--
-- Every watchdog run that applies alerts upserts the single `watchdog` row.
-- `/api/health` reads it and reports `stale` when the last run is older than
-- the window the application enforces, so a silent or delayed scheduler is a
-- visible state instead of an assumption. This is deliberately not an
-- `ice_operational_alerts` row: "the verifier has not run" is not a pipeline
-- condition, and giving it a fingerprint would put it in the alert stream.
--
-- A single row is enforced by the primary key plus the check, so a concurrent
-- writer can never create a second heartbeat. The table is service-role only;
-- both readers and the writer use the service key over PostgREST and are
-- intentionally absent from the generated client types.
create table if not exists public.ice_watchdog_state (
  id text primary key check (id = 'watchdog'),
  last_run_at timestamptz not null
);

alter table public.ice_watchdog_state enable row level security;
revoke all on table public.ice_watchdog_state from public, anon, authenticated;
grant select, insert, update on table public.ice_watchdog_state to service_role;

comment on table public.ice_watchdog_state is
  'Single-row watchdog heartbeat, written by every run that applies alerts and read by /api/health. Service-role only.';
comment on column public.ice_watchdog_state.last_run_at is
  'When the watchdog last completed a run that applies alerts. Staleness is evaluated in the application, not by the database.';
