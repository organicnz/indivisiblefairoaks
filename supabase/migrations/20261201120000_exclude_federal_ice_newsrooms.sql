-- Match the authority of stored HTTP URLs. The discovery placeholder uses
-- ice.gov, so report visibility is keyed to article and fetched page URLs.
create or replace function public.is_federal_ice_newsroom_url(url text)
returns boolean
language sql
immutable
strict
set search_path = ''
as $$
  select url ~* '^https?://([^/?#@]*@)?([^/?#@:]+\.)*(ice|dhs|justice|cbp)\.gov\.?(:[0-9]+)?([/?#]|$)'
$$;

update public.ice_crawl_sources
set enabled = false
where enabled and public.is_federal_ice_newsroom_url(url);

alter table public.ice_crawl_sources
  drop constraint if exists ice_crawl_sources_federal_disabled,
  add constraint ice_crawl_sources_federal_disabled
    check (not enabled or not public.is_federal_ice_newsroom_url(url));

update public.ice_crawl_discoveries
set status = 'rejected', reviewed_at = now(),
    review_note = 'Federal newsroom sources are excluded.'
where status = 'pending' and public.is_federal_ice_newsroom_url(url);

alter table public.ice_crawl_discoveries
  drop constraint if exists ice_crawl_discoveries_federal_pending,
  add constraint ice_crawl_discoveries_federal_pending
    check (status <> 'pending' or not public.is_federal_ice_newsroom_url(url));

update public.ice_source_reports as report
set publication_status = 'draft'
where publication_status = 'published'
  and (
    public.is_federal_ice_newsroom_url(report.source_url)
    or exists (
      select 1 from public.ice_crawl_pages as page
      where page.id = report.page_id
        and (public.is_federal_ice_newsroom_url(page.url)
          or public.is_federal_ice_newsroom_url(page.final_url))
    )
    or (report.provenance = 'crawl' and exists (
      select 1 from public.ice_crawl_sources as source
      where source.id = report.source_id and public.is_federal_ice_newsroom_url(source.url)
    ))
  );

create or replace function public.enforce_ice_newsroom_publication_policy()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_federal_ice_newsroom_url(new.source_url)
    or exists (
      select 1 from public.ice_crawl_pages as page
      where page.id = new.page_id
        and (public.is_federal_ice_newsroom_url(page.url)
          or public.is_federal_ice_newsroom_url(page.final_url))
    )
    or (new.provenance = 'crawl' and exists (
      select 1 from public.ice_crawl_sources as source
      where source.id = new.source_id and public.is_federal_ice_newsroom_url(source.url)
    ))
  then
    raise exception 'Federal newsroom sources are excluded.';
  end if;
  return new;
end;
$$;

drop trigger if exists ice_newsroom_report_insert on public.ice_source_reports;
create trigger ice_newsroom_report_insert
before insert on public.ice_source_reports
for each row execute function public.enforce_ice_newsroom_publication_policy();

drop trigger if exists ice_newsroom_report_publish on public.ice_source_reports;
create trigger ice_newsroom_report_publish
before update on public.ice_source_reports
for each row when (new.publication_status = 'published')
execute function public.enforce_ice_newsroom_publication_policy();

update public.ice_rapid_feed_cache
set payload = payload || '{
  "officialReleases": [],
  "official": {
    "status": "unavailable",
    "sourceName": "Federal newsroom feed",
    "sourceUrl": "",
    "checkedAt": null,
    "latestAt": null,
    "itemCount": 0,
    "note": "Federal newsroom ingestion is disabled."
  }
}'::jsonb;

update public.data_points
set value = replace(replace(value, 'Community + official feed', 'Community feed'),
  'Community + official /', 'Community reports /')
where key in ('ice.header.descriptor', 'ice.feed.eyebrow');

update public.data_points
set value = replace(value,
  'Official releases are summarized by topic so names and case details are not reproduced; open the release for the agency''s full text. They are not live enforcement locations. ', '')
where key = 'ice.feed.footer';
