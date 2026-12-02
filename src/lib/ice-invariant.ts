import { DISCOVERY_SOURCE_LABEL, DISCOVERY_SOURCE_URL } from '@/lib/ice-crawl-constants';
import { planFederalIceCleanup } from '@/lib/ice-federal-cleanup';

/**
 * Federal-lane invariant for the live rapid feed and its crawl store.
 *
 * This is deliberately a pure evaluator: the live runner supplies the public
 * API payload and a snapshot of the database rows, and the unit suite supplies
 * fixtures. The evaluator reuses `planFederalIceCleanup`, so the federal URL
 * policy has one authority instead of a third copy of the domain list.
 *
 * The public payload must not contain an `official`/`officialReleases` shape at
 * all. The persisted cache is allowed to carry the migration's empty cleared
 * lane (`officialReleases: []` and `official.itemCount: 0`) because that is the
 * migration's representation of "no items"; it fails as soon as either carries
 * an item.
 */

const PUBLIC_OFFICIAL_KEYS = new Set(['official', 'officialReleases']);

/** The independent publisher rows the cleanup must not remove. */
export const PRESERVED_INDEPENDENT_OUTLETS = ['Fox News', 'Newsweek'] as const;

/** The live preservation baseline recorded before the cleanup was deployed. */
export const PRESERVED_PUBLISHED_REPORT_FLOOR = 4_373;

/** The baseline independent discovery drafts from the cleanup request. */
export const PRESERVED_DISCOVERY_DRAFT_FLOOR = 205;

/** The known independent-outlet report floors from the pre-gate snapshot. */
export const PRESERVED_OUTLET_REPORT_FLOORS: Readonly<Record<string, number>> = {
  'Fox News': 8,
  Newsweek: 7,
};

export type IceInvariantSource = {
  id: string;
  url: string;
  label: string;
  enabled: boolean;
};

export type IceInvariantPage = {
  id: string;
  source_id: string;
  url: string;
  final_url: string | null;
};

export type IceInvariantReport = {
  id: string;
  source_id: string;
  page_id: string | null;
  source_url: string;
  publication_status: string;
  provenance: string | null;
  source_name: string | null;
};

export type IceInvariantDiscovery = {
  id: string;
  url: string;
  publisher: string | null;
};

export type IceInvariantCacheRow = {
  id: string;
  payload: unknown;
};

export type IceInvariantInput = {
  publicPayload: unknown;
  cacheRows: readonly IceInvariantCacheRow[];
  sources: readonly IceInvariantSource[];
  pages: readonly IceInvariantPage[];
  reports: readonly IceInvariantReport[];
  discoveries: readonly IceInvariantDiscovery[];
};

export type IceInvariantSummary = {
  cacheRows: number;
  cacheOfficialItems: number;
  publicOfficialPaths: string[];
  enabledFederalSources: number;
  federalReports: number;
  federalPages: number;
  publishedReports: number;
  discoveryDrafts: number;
  sentinel: { present: boolean; enabled: boolean | null; label: string | null };
  preservedOutlets: Record<string, boolean>;
};

export type IceInvariantResult = {
  ok: boolean;
  failures: string[];
  summary: IceInvariantSummary;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Find every official-lane key in the public payload, including nested data. */
export function findOfficialLanePaths(value: unknown, path = '$'): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => findOfficialLanePaths(entry, `${path}[${index}]`));
  }
  if (!isRecord(value)) return [];

  const paths: string[] = [];
  for (const [key, entry] of Object.entries(value)) {
    const nextPath = `${path}.${key}`;
    if (PUBLIC_OFFICIAL_KEYS.has(key)) {
      paths.push(nextPath);
    } else {
      paths.push(...findOfficialLanePaths(entry, nextPath));
    }
  }
  return paths;
}

/**
 * Recursively inspect the cache's official object. Every non-empty array or
 * positive itemCount is an official item, regardless of which nested key holds
 * it. Empty arrays and zero counts are the migration's cleared representation
 * of the lane and are valid here.
 */
function countOfficialValue(
  value: unknown,
  path: string,
  rowId: string,
  failures: string[]
): number {
  if (Array.isArray(value)) {
    if (value.length > 0) {
      failures.push(
        `ice_rapid_feed_cache[${rowId}]: ${path} contains ${value.length} official item(s)`
      );
    }
    return value.length;
  }
  if (!isRecord(value)) return 0;

  let count = 0;
  for (const [key, entry] of Object.entries(value)) {
    const nextPath = `${path}.${key}`;
    if (key === 'itemCount') {
      if (typeof entry === 'number' && entry > 0) {
        count += entry;
        failures.push(`ice_rapid_feed_cache[${rowId}]: ${nextPath} is ${entry}, expected 0`);
      } else if (entry !== undefined && typeof entry !== 'number') {
        failures.push(`ice_rapid_feed_cache[${rowId}]: ${nextPath} is not a number`);
      }
      continue;
    }
    count += countOfficialValue(entry, nextPath, rowId, failures);
  }
  return count;
}

/**
 * Count items in the persisted cache's cleared official lane. The top-level
 * `officialReleases` lane is the only top-level official array in the current
 * contract; `items` and `releases` are deliberately not treated as official
 * there because they are not part of that contract and a future community
 * payload may use them.
 */
function cacheOfficialItemCount(payload: unknown, rowId: string, failures: string[]): number {
  if (!isRecord(payload)) {
    failures.push(`ice_rapid_feed_cache[${rowId}]: payload is not a JSON object`);
    return 0;
  }

  let count = 0;
  const releases = payload.officialReleases;
  if (releases !== undefined) {
    if (!Array.isArray(releases)) {
      failures.push(`ice_rapid_feed_cache[${rowId}]: officialReleases is not an array`);
    } else if (releases.length > 0) {
      count += releases.length;
      failures.push(
        `ice_rapid_feed_cache[${rowId}]: officialReleases contains ${releases.length} official item(s)`
      );
    }
  }

  const official = payload.official;
  if (official !== undefined) {
    if (!isRecord(official)) {
      failures.push(`ice_rapid_feed_cache[${rowId}]: official is not an object`);
    } else {
      count += countOfficialValue(official, 'official', rowId, failures);
    }
  }

  return count;
}

function outletReportCount(input: IceInvariantInput, outlet: string): number {
  const needle = outlet.toLowerCase();
  return input.reports.filter(
    (report) => report.source_name?.toLowerCase().includes(needle) === true
  ).length;
}

/** Evaluate the federal-lane and preservation invariants without I/O. */
export function evaluateIceInvariant(input: IceInvariantInput): IceInvariantResult {
  const failures: string[] = [];
  const publicOfficialPaths = findOfficialLanePaths(input.publicPayload);

  if (!isRecord(input.publicPayload)) {
    failures.push('public /api/ice-rapid: payload is not a JSON object');
  }
  if (publicOfficialPaths.length > 0) {
    failures.push(
      `public /api/ice-rapid: official lane present at ${publicOfficialPaths.join(', ')}`
    );
  }

  let cacheOfficialItems = 0;
  for (const row of input.cacheRows) {
    cacheOfficialItems += cacheOfficialItemCount(row.payload, row.id, failures);
  }

  // Reuse the cleanup planner for the source/page/report closure. It owns the
  // federal URL policy and the exact sentinel exception; this gate only reads
  // its result and adds the enabled-source assertion.
  const plan = planFederalIceCleanup({
    sources: input.sources,
    pages: input.pages,
    reports: input.reports,
    discoveries: [],
  });
  const enabledFederalSources = plan.sources.filter((source) => source.enabled);
  if (enabledFederalSources.length > 0) {
    failures.push(
      `ice_crawl_sources: ${enabledFederalSources.length} enabled federal source(s): ${enabledFederalSources
        .map((source) => `${source.label} <${source.url}>`)
        .join(', ')}`
    );
  }
  if (plan.pages.length > 0) {
    failures.push(`ice_crawl_pages: ${plan.pages.length} federal page(s) remain`);
  }
  if (plan.reports.length > 0) {
    failures.push(`ice_source_reports: ${plan.reports.length} federal report(s) remain`);
  }

  const publishedReports = input.reports.filter(
    (report) => report.publication_status === 'published'
  ).length;
  if (publishedReports < PRESERVED_PUBLISHED_REPORT_FLOOR) {
    failures.push(
      `preservation: ${publishedReports} published community report(s) remain, expected at least ${PRESERVED_PUBLISHED_REPORT_FLOOR}`
    );
  }

  const discoveryDrafts = input.reports.filter(
    (report) => report.publication_status === 'draft' && report.provenance === 'discovery'
  ).length;
  if (discoveryDrafts < PRESERVED_DISCOVERY_DRAFT_FLOOR) {
    failures.push(
      `preservation: ${discoveryDrafts} independent discovery draft(s) remain, expected at least ${PRESERVED_DISCOVERY_DRAFT_FLOOR}`
    );
  }

  const sentinel = input.sources.find((source) => source.url === DISCOVERY_SOURCE_URL);
  if (!sentinel) {
    failures.push(
      `preservation: ${DISCOVERY_SOURCE_LABEL} sentinel <${DISCOVERY_SOURCE_URL}> is missing`
    );
  } else {
    if (sentinel.enabled) {
      failures.push(`preservation: ${DISCOVERY_SOURCE_LABEL} sentinel is enabled`);
    }
    if (sentinel.label !== DISCOVERY_SOURCE_LABEL) {
      failures.push(
        `preservation: sentinel <${DISCOVERY_SOURCE_URL}> has label ${JSON.stringify(sentinel.label)}, expected ${JSON.stringify(DISCOVERY_SOURCE_LABEL)}`
      );
    }
  }

  const preservedOutlets: Record<string, boolean> = {};
  for (const outlet of PRESERVED_INDEPENDENT_OUTLETS) {
    const floor = PRESERVED_OUTLET_REPORT_FLOORS[outlet] ?? 1;
    const count = outletReportCount(input, outlet);
    preservedOutlets[outlet] = count >= floor;
    if (count < floor) {
      failures.push(
        `preservation: independent outlet ${outlet} has ${count} report(s), expected at least ${floor}`
      );
    }
  }

  return {
    ok: failures.length === 0,
    failures,
    summary: {
      cacheRows: input.cacheRows.length,
      cacheOfficialItems,
      publicOfficialPaths,
      enabledFederalSources: enabledFederalSources.length,
      federalReports: plan.reports.length,
      federalPages: plan.pages.length,
      publishedReports,
      discoveryDrafts,
      sentinel: {
        present: Boolean(sentinel),
        enabled: sentinel ? sentinel.enabled : null,
        label: sentinel?.label ?? null,
      },
      preservedOutlets,
    },
  };
}
