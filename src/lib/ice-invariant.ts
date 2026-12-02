import { DISCOVERY_SOURCE_LABEL, DISCOVERY_SOURCE_URL } from '@/lib/ice-crawl-constants';
import { planFederalIceCleanup } from '@/lib/ice-federal-cleanup';
import { PRESERVED_INDEPENDENT_OUTLETS } from '@/lib/ice-invariant-outlets';
import baselineJson from './ice-invariant-baseline.json';

export { PRESERVED_INDEPENDENT_OUTLETS } from '@/lib/ice-invariant-outlets';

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
 * an item. The preservation checks use checked-in report identities, not
 * counts, so replacing a baseline row cannot pass.
 */

const PUBLIC_OFFICIAL_KEYS = new Set(['official', 'officialReleases']);
const MAX_MISSING_IDS = 8;

/** Identity keys a retired official release has; a title alone is not an item. */
const OFFICIAL_ITEM_IDENTITY_KEYS = ['id', 'sourceUrl', 'publishedAt'] as const;

export type IceInvariantBaseline = {
  publishedCommunityReportIds: readonly string[];
  discoveryDraftIds: readonly string[];
  outletReportIds: Readonly<Record<string, readonly string[]>>;
  _counts?: {
    publishedCommunityReports: number;
    independentDiscoveryDrafts: number;
    outletReports: Readonly<Record<string, number>>;
  };
};

/**
 * Checked-in preservation identities, captured from the hosted test project by
 * `scripts/capture-ice-invariant-baseline.mjs`. This is deliberately an
 * identity contract rather than a count: deleting a baseline row and adding a
 * different row with the same count must fail.
 */
export const ICE_INVARIANT_BASELINE = baselineJson as IceInvariantBaseline;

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
  baselineMissing: {
    publishedCommunityReports: number;
    discoveryDrafts: number;
    outlets: Record<string, number>;
  };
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
function findOfficialLanePaths(value: unknown, path = '$'): string[] {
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

/** A release-shaped object from the retired official lane. */
function isOfficialItem(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return OFFICIAL_ITEM_IDENTITY_KEYS.some(
    (key) => typeof value[key] === 'string' && value[key].trim().length > 0
  );
}

/**
 * Find release-shaped leaves at any depth under the cache's official object.
 * Traversing both arrays and objects means a compact error array such as
 * `official.errors: ["fetch failed"]` or `[{ title: "fetch failed" }]` is not
 * a release, while `official.groups: [[{ id: "release" }]]` still is.
 */
function findOfficialItemPaths(value: unknown, path: string, allowSelf = true): string[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry, index) => findOfficialItemPaths(entry, `${path}[${index}]`));
  }
  if (!isRecord(value)) return [];
  if (allowSelf && isOfficialItem(value)) return [path];

  return Object.entries(value).flatMap(([key, entry]) =>
    key === 'itemCount' ? [] : findOfficialItemPaths(entry, `${path}.${key}`)
  );
}

/** Validate every itemCount leaf, including nested objects and arrays. */
function checkOfficialItemCounts(
  value: unknown,
  path: string,
  rowId: string,
  failures: string[]
): number {
  if (Array.isArray(value)) {
    return value.reduce(
      (count, entry, index) =>
        count + checkOfficialItemCounts(entry, `${path}[${index}]`, rowId, failures),
      0
    );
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
    count += checkOfficialItemCounts(entry, nextPath, rowId, failures);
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
      // The root object is source metadata (`sourceUrl`, `sourceName`, ...), not
      // a release item. Start at its children so a cleared source object with a
      // populated URL is not mistaken for an official lane.
      const itemPaths = findOfficialItemPaths(official, 'official', false);
      if (itemPaths.length > 0) {
        const shownPaths = itemPaths.slice(0, 4).join(', ');
        const more = itemPaths.length > 4 ? `, … (${itemPaths.length - 4} more)` : '';
        failures.push(
          `ice_rapid_feed_cache[${rowId}]: official contains ${itemPaths.length} official item(s) at ${shownPaths}${more}`
        );
      }
      count += itemPaths.length;
      count += checkOfficialItemCounts(official, 'official', rowId, failures);
    }
  }

  return count;
}

function missingIdsLabel(ids: readonly string[]): string {
  const shown = ids.slice(0, MAX_MISSING_IDS).join(', ');
  return ids.length > MAX_MISSING_IDS
    ? `${shown}, … (${ids.length - MAX_MISSING_IDS} more)`
    : shown;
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

  const reportsById = new Map(input.reports.map((report) => [report.id, report]));
  const publishedReports = input.reports.filter(
    (report) => report.publication_status === 'published'
  ).length;
  const discoveryDrafts = input.reports.filter(
    (report) => report.publication_status === 'draft' && report.provenance === 'discovery'
  ).length;

  const publishedBaselineIds = ICE_INVARIANT_BASELINE.publishedCommunityReportIds;
  if (publishedBaselineIds.length === 0) {
    failures.push('baseline: no published community report identities are recorded');
  }
  const missingPublishedIds = publishedBaselineIds.filter(
    (id) => reportsById.get(id)?.publication_status !== 'published'
  );
  if (missingPublishedIds.length > 0) {
    failures.push(
      `preservation: ${missingPublishedIds.length} baseline published community report(s) missing; missing ids: ${missingIdsLabel(missingPublishedIds)}`
    );
  }

  const discoveryBaselineIds = ICE_INVARIANT_BASELINE.discoveryDraftIds;
  if (discoveryBaselineIds.length === 0) {
    failures.push('baseline: no independent discovery draft identities are recorded');
  }
  const missingDiscoveryIds = discoveryBaselineIds.filter((id) => {
    const report = reportsById.get(id);
    return report?.publication_status !== 'draft' || report?.provenance !== 'discovery';
  });
  if (missingDiscoveryIds.length > 0) {
    failures.push(
      `preservation: ${missingDiscoveryIds.length} baseline independent discovery draft(s) missing; missing ids: ${missingIdsLabel(missingDiscoveryIds)}`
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
  const missingOutletIds: Record<string, number> = {};
  for (const outlet of PRESERVED_INDEPENDENT_OUTLETS) {
    const baselineIds = ICE_INVARIANT_BASELINE.outletReportIds[outlet] ?? [];
    if (baselineIds.length === 0) {
      failures.push(`baseline: independent outlet ${outlet} has no recorded report identities`);
    }
    const missing = baselineIds.filter((id) => {
      const report = reportsById.get(id);
      return report?.source_name?.toLowerCase().includes(outlet.toLowerCase()) !== true;
    });
    preservedOutlets[outlet] = missing.length === 0;
    missingOutletIds[outlet] = missing.length;
    if (missing.length > 0) {
      failures.push(
        `preservation: independent outlet ${outlet} is missing ${missing.length} baseline report(s); missing ids: ${missingIdsLabel(missing)}`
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
      baselineMissing: {
        publishedCommunityReports: missingPublishedIds.length,
        discoveryDrafts: missingDiscoveryIds.length,
        outlets: missingOutletIds,
      },
    },
  };
}
