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

export function isFederalNewsroomUrl(raw: string | URL): boolean {
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/\.$/, '');
    return FEDERAL_NEWSROOM_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}
