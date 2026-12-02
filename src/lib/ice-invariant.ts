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
const CACHE_OFFICIAL_ARRAY_KEYS = ['officialReleases', 'items', 'releases'] as const;

/** The independent publisher rows the cleanup must not remove. */
export const PRESERVED_INDEPENDENT_OUTLETS = ['Fox News', 'Newsweek'] as const;

/** The baseline independent discovery drafts from the cleanup request. */
export const PRESERVED_DISCOVERY_DRAFT_FLOOR = 205;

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
 * Count items in the persisted cache's cleared official lane. An empty lane is
 * valid; a missing lane is valid too. Anything non-empty is a regression.
 */
function cacheOfficialItemCount(payload: unknown, rowId: string, failures: string[]): number {
  if (!isRecord(payload)) {
    failures.push(`ice_rapid_feed_cache[${rowId}]: payload is not a JSON object`);
    return 0;
  }

  let count = 0;
  for (const key of CACHE_OFFICIAL_ARRAY_KEYS) {
    const value = payload[key];
    if (value === undefined) continue;
    if (!Array.isArray(value)) {
      failures.push(`ice_rapid_feed_cache[${rowId}]: ${key} is not an array`);
      continue;
    }
    if (value.length > 0) {
      count += value.length;
      failures.push(
        `ice_rapid_feed_cache[${rowId}]: ${key} contains ${value.length} official item(s)`
      );
    }
  }

  const official = payload.official;
  if (official !== undefined) {
    if (!isRecord(official)) {
      failures.push(`ice_rapid_feed_cache[${rowId}]: official is not an object`);
    } else {
      const itemCount = official.itemCount;
      if (typeof itemCount === 'number' && itemCount > 0) {
        count += itemCount;
        failures.push(
          `ice_rapid_feed_cache[${rowId}]: official.itemCount is ${itemCount}, expected 0`
        );
      } else if (itemCount !== undefined && typeof itemCount !== 'number') {
        failures.push(`ice_rapid_feed_cache[${rowId}]: official.itemCount is not a number`);
      }
    }
  }

  return count;
}

function outletPresent(input: IceInvariantInput, outlet: string): boolean {
  const needle = outlet.toLowerCase();
  return (
    input.reports.some((report) => report.source_name?.toLowerCase().includes(needle) === true) ||
    input.discoveries.some(
      (discovery) => discovery.publisher?.toLowerCase().includes(needle) === true
    )
  );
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
  if (publishedReports === 0) {
    failures.push('preservation: no published community reports remain');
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
    const present = outletPresent(input, outlet);
    preservedOutlets[outlet] = present;
    if (!present) {
      failures.push(`preservation: independent outlet ${outlet} is missing`);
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
