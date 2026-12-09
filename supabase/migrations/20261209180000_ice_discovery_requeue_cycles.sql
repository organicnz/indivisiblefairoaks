-- Retry exhaustion is a cooldown, not a dead end.
--
-- `20261205100000_ice_discovery_exhausted_state.sql` made `exhausted` a real
-- status so a spent automatic budget could not masquerade as `pending`. That
-- fixed the accounting, but it left the rows terminal: no queue selected them
-- again, and the only durable signal was a `ice-discoveries-exhausted` warning
-- that could never clear until a human opened the review queue. On 2026-12-09
-- 25 candidates sat there for up to two weeks after transient publisher
-- failures ("error sending request …"), while the warning was reported as if
-- it were a permanent condition.
--
-- This migration makes the state cyclic and bounded:
--
--   * `requeue_count` counts how many fresh budgets a row has received.
--   * `exhausted_at` records when the current budget was spent.
--   * `requeue_exhausted_ice_crawl_discoveries()` returns overdue rows to
--     `pending` with a fresh attempt budget, and *terminally skips* a row that
--     has already used the maximum number of cycles. A terminal skip is an
--     automatic `rejected` with a reason that names the failure, so nothing
--     sits in an un-selectable state forever.
--
-- The cooldown is a function argument rather than a constant here: the Edge
-- intake, the Next intake and the watchdog pass the same values, and a test
-- pins those values to the TypeScript constants. Six hours gives a publisher
-- outage time to clear without re-spending a batch every five minutes, and
-- three cycles bound the total work at 24 chances over roughly a day and a
-- half. After that the row is a clear, reviewable rejection.

alter table public.ice_crawl_discoveries
  add column if not exists requeue_count integer not null default 0,
  add column if not exists exhausted_at timestamptz;

comment on column public.ice_crawl_discoveries.requeue_count is
  'How many fresh retry budgets this candidate has received. At the policy maximum the row is terminally skipped instead of requeued.';
comment on column public.ice_crawl_discoveries.exhausted_at is
  'When the current automatic budget was spent. The requeue function selects rows whose cooldown has elapsed from this instant.';

-- Rows that were already terminal when this migration lands get the earliest
-- honest timestamp: the last attempt is when the budget was spent. The
-- fallbacks keep a row with no attempt history selectable rather than hidden.
update public.ice_crawl_discoveries
   set exhausted_at = coalesce(exhausted_at, last_attempt_at, discovered_at, now())
 where status = 'exhausted'
   and exhausted_at is null;

-- Replace the attempt function so the transition also stamps the clock the
-- requeue function reads. The ceiling and the `pending` guard are unchanged.
create or replace function public.record_ice_discovery_attempt(
  p_id uuid,
  p_note text,
  p_max_attempts integer default 6
)
returns table (status text, attempt_count integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  next_count integer;
  max_attempts integer := least(greatest(coalesce(p_max_attempts, 6), 1), 6);
begin
  update public.ice_crawl_discoveries as d
     set attempt_count = d.attempt_count + 1,
         last_attempt_at = now(),
         reviewed_at = null,
         status = case
           when d.attempt_count + 1 >= max_attempts then 'exhausted'
           else d.status
         end,
         exhausted_at = case
           when d.attempt_count + 1 >= max_attempts then now()
           else d.exhausted_at
         end,
         review_note = left(
           case
             when d.attempt_count + 1 >= max_attempts then
               'retry limit reached: ' ||
                 regexp_replace(coalesce(nullif(p_note, ''), 'auto retry'),
                                '^auto retry:[[:space:]]*', '')
             else coalesce(nullif(p_note, ''), 'auto retry')
           end,
           500
         )
   where d.id = p_id
     and d.status = 'pending'
   returning d.attempt_count into next_count;

  if next_count is null then
    return;
  end if;

  return query
    select d.status, d.attempt_count
      from public.ice_crawl_discoveries d
     where d.id = p_id;
end;
$$;

revoke all on function public.record_ice_discovery_attempt(uuid, text, integer)
  from public, anon, authenticated;
grant execute on function public.record_ice_discovery_attempt(uuid, text, integer)
  to service_role;

-- Requeue due rows, or skip them terminally once the cycle budget is spent.
--
-- Two data-modifying CTEs with disjoint predicates: a row is requeued when its
-- `requeue_count` is below the maximum, and skipped otherwise. The updates
-- re-check `status = 'exhausted'` so two concurrent callers (the edge intake and
-- the watchdog) cannot both claim the same row; the second one sees the new
-- status and matches nothing.
create or replace function public.requeue_exhausted_ice_crawl_discoveries(
  p_limit integer default 50,
  p_cooldown interval default interval '6 hours',
  p_max_requeues integer default 3
)
returns table (requeued integer, skipped integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  batch_limit integer := least(greatest(coalesce(p_limit, 50), 1), 200);
  cooldown interval := greatest(coalesce(p_cooldown, interval '6 hours'), interval '0');
  max_requeues integer := least(greatest(coalesce(p_max_requeues, 3), 1), 10);
begin
  return query
  with due as (
    select d.id, d.requeue_count
      from public.ice_crawl_discoveries d
     where d.status = 'exhausted'
       and coalesce(d.exhausted_at, d.last_attempt_at, d.discovered_at) <= now() - cooldown
     order by coalesce(d.exhausted_at, d.last_attempt_at, d.discovered_at) asc
     limit batch_limit
  ),
  requeued_rows as (
    update public.ice_crawl_discoveries d
       set status = 'pending',
           attempt_count = 0,
           requeue_count = d.requeue_count + 1,
           reviewed_at = null,
           exhausted_at = null,
           last_attempt_at = null,
           review_note = left(
             'requeued for retry cycle ' || (d.requeue_count + 1) || '; previous: ' ||
               coalesce(nullif(d.review_note, ''), 'automatic retry budget spent'),
             500
           )
      from due
     where d.id = due.id
       and due.requeue_count < max_requeues
       and d.status = 'exhausted'
    returning d.id
  ),
  skipped_rows as (
    update public.ice_crawl_discoveries d
       set status = 'rejected',
           reviewed_at = now(),
           review_note = left(
             'auto: skipped after ' || max_requeues || ' retry cycles; last failure: ' ||
               coalesce(nullif(d.review_note, ''), 'publisher unreachable'),
             500
           )
      from due
     where d.id = due.id
       and due.requeue_count >= max_requeues
       and d.status = 'exhausted'
    returning d.id
  )
  select (select count(*) from requeued_rows)::integer,
         (select count(*) from skipped_rows)::integer;
end;
$$;

revoke all on function
  public.requeue_exhausted_ice_crawl_discoveries(integer, interval, integer)
  from public, anon, authenticated;
grant execute on function
  public.requeue_exhausted_ice_crawl_discoveries(integer, interval, integer)
  to service_role;

-- The requeue scan is `status = 'exhausted'` ordered by the effective clock.
-- The partial expression index keeps that read proportional to the backlog
-- rather than the table.
create index if not exists ice_crawl_discoveries_exhausted_due_idx
  on public.ice_crawl_discoveries ((coalesce(exhausted_at, last_attempt_at, discovered_at)))
  where status = 'exhausted';

notify pgrst, 'reload schema';
