-- A candidate that spends its automatic retry budget used to stay `pending`
-- with `attempt_count` at the ceiling. Every reader then had to know the
-- implicit rule: the retry queue skips it (`attempt_count < 6`), the intake
-- count skips it too, and only `ice_scan_health` still counted it — so the
-- backlog an operator read and the rows that actually existed disagreed by
-- exactly the number of dead candidates, and nothing named them.
--
-- This migration makes that state explicit and structural:
--
--   * `exhausted` is a real status. It carries the last failure reason in
--     `review_note` and a null `reviewed_at` (no human has decided it yet).
--   * The ceiling lives in the function that increments the counter, so the
--     edge scan and the Next intake cannot disagree about where it is.
--   * A CHECK forbids `pending` at or above the ceiling, so "un-retryable and
--     un-reportable" cannot be expressed by any writer — including service_role
--     posting to PostgREST directly.
--
-- The row stays reviewable. The admin queue lists `pending` and `exhausted`
-- together and approve/reject still works on either, so a reporter can rescue a
-- candidate the automatic budget gave up on.

-- 1. Allow the terminal state. The original constraint was declared inline, so
--    its generated name is not worth depending on: drop whatever CHECK mentions
--    `status` on this table, then add the named one.
do $status$
declare
  existing text;
begin
  for existing in
    select con.conname
      from pg_constraint con
     where con.conrelid = 'public.ice_crawl_discoveries'::regclass
       and con.contype = 'c'
       and pg_get_constraintdef(con.oid) like '%status%'
       -- The budget CHECK added below also mentions `status`; it does not exist
       -- yet, but a future migration copying this loop must not drop it too.
       and con.conname <> 'ice_crawl_discoveries_pending_budget_check'
  loop
    execute format('alter table public.ice_crawl_discoveries drop constraint %I', existing);
  end loop;

  alter table public.ice_crawl_discoveries
    add constraint ice_crawl_discoveries_status_check
    check (status in ('pending', 'approved', 'rejected', 'exhausted'));
end
$status$;

-- 2. Move the rows that are already dead into the new state, keeping the last
--    failure reason. A note that already says "retry limit reached" is kept
--    verbatim; anything else is prefixed so the reason stays legible.
update public.ice_crawl_discoveries
   set status = 'exhausted',
       reviewed_at = null,
       review_note = left(
         case
           when coalesce(review_note, '') like 'retry limit reached:%' then review_note
           else 'retry limit reached: ' ||
             coalesce(nullif(review_note, ''), 'automatic retry budget spent')
         end,
         500
       )
 where status = 'pending'
   and attempt_count >= 6;

comment on column public.ice_crawl_discoveries.status is
  'pending while retryable, exhausted once the automatic retry budget is spent (still reviewable), approved or rejected after a human decision.';

-- 3. One ceiling, owned by the function that spends the budget.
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
  -- The database owns the ceiling. A caller may ask for less, never for more:
  -- a larger value would leave a row pending past the point the retry queue
  -- stops selecting it, which is the state this migration removes.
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

-- 4. Make the invariant structural. Every path that spends an attempt goes
--    through the function above; a direct write that pushed `attempt_count` to
--    the ceiling while leaving the row `pending` would now be rejected instead
--    of silently creating a candidate no queue would ever select again.
do $budget$
begin
  if not exists (
    select 1
      from pg_constraint
     where conrelid = 'public.ice_crawl_discoveries'::regclass
       and conname = 'ice_crawl_discoveries_pending_budget_check'
  ) then
    alter table public.ice_crawl_discoveries
      add constraint ice_crawl_discoveries_pending_budget_check
      check (status <> 'pending' or attempt_count < 6);
  end if;
end
$budget$;

-- The exhausted queue is read as "oldest first" by the admin review page and
-- counted by the watchdog; both want the same ordering.
create index if not exists ice_crawl_discoveries_exhausted_idx
  on public.ice_crawl_discoveries (last_attempt_at desc, discovered_at desc)
  where status = 'exhausted';

notify pgrst, 'reload schema';
