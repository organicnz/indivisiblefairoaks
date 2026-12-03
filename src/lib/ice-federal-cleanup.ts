import { DISCOVERY_SOURCE_URL } from '@/lib/ice-crawl-constants';
import {
  isFederalNewsroomUrl,
  isRetiredFederalCopyKey,
  RETIRED_FEDERAL_COPY_KEYS,
  RETIRED_OFFICIAL_COPY_PREFIXES,
} from '../../supabase/functions/_shared/ice-source-policy';

export { isRetiredFederalCopyKey, RETIRED_FEDERAL_COPY_KEYS, RETIRED_OFFICIAL_COPY_PREFIXES };

/**
 * A source row that can be safely deleted by the one-off federal cleanup.
 *
 * A disabled federal-URL source is not automatically a publisher: the
 * nationwide discovery lane uses a disabled `https://www.ice.gov/` sentinel to
 * hold community candidates before review. It is kept by exact URL identity,
 * so a post-migration database with disabled federal publishers still gets
 * cleaned up. The sentinel is the only federal-URL source preserved.
 */
export type IceFederalCleanupSource = {
  id: string;
  url: string;
  label: string;
  enabled: boolean;
};

export type IceFederalCleanupPage = {
  id: string;
  source_id: string;
  url: string;
  final_url: string | null;
};

export type IceFederalCleanupReport = {
  id: string;
  source_id: string;
  page_id: string | null;
  source_url: string;
  publication_status: string;
};

export type IceFederalCleanupDiscovery = {
  id: string;
  url: string;
};

export type IceFederalCleanupPlan = {
  sources: IceFederalCleanupSource[];
  pages: IceFederalCleanupPage[];
  reports: IceFederalCleanupReport[];
  discoveries: IceFederalCleanupDiscovery[];
  /** The exact nationwide-discovery sentinel, kept for its candidate queue. */
  preservedFederalSources: IceFederalCleanupSource[];
};

export type IceFederalCleanupInput = {
  sources: readonly IceFederalCleanupSource[];
  pages: readonly IceFederalCleanupPage[];
  reports: readonly IceFederalCleanupReport[];
  discoveries: readonly IceFederalCleanupDiscovery[];
};

function isFederalPage(page: IceFederalCleanupPage): boolean {
  return (
    isFederalNewsroomUrl(page.url) ||
    (page.final_url !== null && isFederalNewsroomUrl(page.final_url))
  );
}

/**
 * Build the deletion set without touching the database.
 *
 * The source/page/report closure mirrors the database policy migration:
 * federal-URL publishers are removed, pages linked to them are removed, and
 * reports are removed when their own URL, publisher, or fetched page is
 * federal. The only deliberate exception is the exact nationwide-discovery
 * sentinel, which is discovery infrastructure rather than a publisher. All
 * other federal-URL sources are selected even when disabled, so a database
 * that has already applied the migration still gets fully cleaned.
 */
export function planFederalIceCleanup(input: IceFederalCleanupInput): IceFederalCleanupPlan {
  const federalSources = input.sources.filter((source) => isFederalNewsroomUrl(source.url));
  const sources = federalSources.filter((source) => source.url !== DISCOVERY_SOURCE_URL);
  const preservedFederalSources = federalSources.filter(
    (source) => source.url === DISCOVERY_SOURCE_URL
  );
  const sourceIds = new Set(sources.map((source) => source.id));

  const pages = input.pages.filter((page) => sourceIds.has(page.source_id) || isFederalPage(page));
  const pageIds = new Set(pages.map((page) => page.id));

  const reports = input.reports.filter(
    (report) =>
      sourceIds.has(report.source_id) ||
      isFederalNewsroomUrl(report.source_url) ||
      (report.page_id !== null && pageIds.has(report.page_id))
  );

  const discoveries = input.discoveries.filter((discovery) => isFederalNewsroomUrl(discovery.url));

  return { sources, pages, reports, discoveries, preservedFederalSources };
}

export const FEDERAL_LANE_CLEARED = {
  status: 'unavailable',
  sourceName: 'Federal newsroom feed',
  sourceUrl: '',
  checkedAt: null,
  latestAt: null,
  itemCount: 0,
  note: 'Federal newsroom ingestion is disabled.',
} as const;

/**
 * Keep the community feed and alerts, but remove every federal-release field
 * from a cached rapid payload. The shape matches the migration's JSONB update.
 */
export function clearFederalLaneFromRapidPayload(
  payload: Record<string, unknown>
): Record<string, unknown> {
  const cleaned = { ...payload };
  delete cleaned.officialReleases;
  delete cleaned.official;
  return cleaned;
}

const FEDERAL_FOOTER_SENTENCE =
  "Official releases are summarized by topic so names and case details are not reproduced; open the release for the agency's full text. They are not live enforcement locations. ";

export const FEDERAL_FEED_COPY_KEYS = [
  'ice.header.descriptor',
  'ice.feed.eyebrow',
  'ice.feed.footer',
] as const;

/** True when the persisted rapid cache still carries any federal-lane data. */
export function rapidPayloadHasFederalLane(payload: Record<string, unknown>): boolean {
  const releases = payload.officialReleases;
  if (releases !== undefined && (!Array.isArray(releases) || releases.length > 0)) return true;
  return payload.official !== undefined;
}

/**
 * Scrub public-facing copy that still advertises the retired official lane.
 * This is intentionally the same literal replacement as the migration.
 */
export function scrubFederalFeedCopy(key: string, value: string): string {
  if (key === 'ice.header.descriptor' || key === 'ice.feed.eyebrow') {
    return value
      .replaceAll('Community + official feed', 'Community feed')
      .replaceAll('Community + official /', 'Community reports /');
  }
  if (key === 'ice.feed.footer') {
    return value.replaceAll(FEDERAL_FOOTER_SENTENCE, '');
  }
  return value;
}
