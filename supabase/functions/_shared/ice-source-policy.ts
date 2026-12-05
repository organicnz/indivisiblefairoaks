export const FEDERAL_NEWSROOM_DOMAINS = ['ice.gov', 'dhs.gov', 'justice.gov', 'cbp.gov'];

/**
 * Anchored, case-insensitive PostgreSQL regular expression for public reads.
 *
 * `%` in SQL LIKE spans `/`, so a pattern such as `https://%.ice.gov/%` also
 * matches `https://example.com/?next=https://www.ice.gov/x` and would hide an
 * independent story that merely mentions a federal host. This expression only
 * matches when the scheme and authority put the federal domain at the host:
 * optional userinfo, any subdomains, an optional trailing dot and port, and a
 * path/query/fragment or end-of-string boundary. It also covers bare
 * `https://ice.gov` forms that the old trailing-slash patterns missed.
 *
 * This is defense in depth: the migration is still authoritative for page- and
 * source-linked rows, but a row whose own source_url is a federal newsroom must
 * never reach the archive or export even if the app is deployed first.
 */
export const FEDERAL_NEWSROOM_URL_REGEX =
  '^https?://([^/?#@]*@)?([^/?#@:]+\\.)*(ice|dhs|justice|cbp)\\.gov\\.?(:[0-9]+)?([/?#]|$)';

export const FEDERAL_SOURCE_BLOCK_MESSAGE = 'Federal newsroom sources are excluded.';

/**
 * Copy families for the retired official-release lane. These are prefixes, not
 * only exact keys, so a database that predates the retire migration cannot
 * expose a new label in one of these families through any public read.
 */
export const RETIRED_OFFICIAL_COPY_PREFIXES = [
  'ice.feed.official.',
  'ice.feed.empty.official.',
  'ice.rapid.sources.official.',
] as const;

export function isRetiredFederalCopyKey(key: string): boolean {
  return RETIRED_OFFICIAL_COPY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/** The minimum shape shared by every public data-point read. */
export type PublicDataPointRow = { key: string; value: string };

/**
 * The one public projection for data points. It drops every retired official
 * family and builds the key-value map from the same surviving rows, so no
 * caller can filter one shape and not the other. Extra row fields are
 * preserved for API callers that need them.
 */
export function projectPublicDataPoints<T extends PublicDataPointRow>(
  rows: readonly T[] | null | undefined
): { rows: T[]; dataPoints: Record<string, string> } {
  const publicRows: T[] = [];
  const dataPoints: Record<string, string> = {};
  for (const row of rows ?? []) {
    if (isRetiredFederalCopyKey(row.key)) continue;
    publicRows.push(row);
    dataPoints[row.key] = row.value;
  }
  return { rows: publicRows, dataPoints };
}

export function isFederalNewsroomUrl(raw: string | URL): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/\.$/, '');
    return FEDERAL_NEWSROOM_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}
