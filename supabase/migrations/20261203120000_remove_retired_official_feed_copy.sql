-- The federal newsroom section was removed, but these seeded labels remained in
-- databases that had already applied 20261201120000. Delete the copy outright
-- so no client can render an "Official ICE release" affordance again.
delete from public.data_points
where key in (
  'ice.feed.official.badge',
  'ice.feed.official.link',
  'ice.feed.empty.official.title',
  'ice.feed.empty.official.body',
  'ice.rapid.sources.official.body',
  'ice.rapid.sources.official.link'
)
or key like 'ice.feed.official.%'
or key like 'ice.feed.empty.official.%'
or key like 'ice.rapid.sources.official.%';
