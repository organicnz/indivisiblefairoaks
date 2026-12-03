-- Public reads and the cleanup delete the retired official-release labels, but
-- an admin upsert or a restored row could recreate one. Reject the whole
-- retired family at the database boundary so the removal is durable.
alter table public.data_points
  drop constraint if exists data_points_retired_official_copy_check,
  add constraint data_points_retired_official_copy_check
    check (
      key not like 'ice.feed.official.%'
      and key not like 'ice.feed.empty.official.%'
      and key not like 'ice.rapid.sources.official.%'
    );
