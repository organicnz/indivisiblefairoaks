import { describeSlugConflict, unreachableContentSlugs } from '@/lib/content';
import { isCopyRegionSlug } from '@/lib/copy-regions';

/**
 * One path segment that can be turned into a same-site URL.
 *
 * The destination is concatenated with `/` and parsed with `new URL`. Without
 * this check, `//evil.example` is a protocol-relative URL and `evil/../x` is a
 * different path: both would turn a database answer into an open redirect. A
 * page slug is letters, digits, `_` and `-` only; that also keeps a `.`, `%`,
 * `?` and `#` out of the address.
 *
 * Uppercase and `_` are allowed because older imported rows can contain them.
 * The editor's title-to-slug rule produces lowercase hyphenated slugs, but the
 * redirect must serve an address the site already had before the rule existed.
 */
const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;
const MAX_SLUG_LENGTH = 120;

export function isSafeContentSlug(slug: string): boolean {
  return slug.length > 0 && slug.length <= MAX_SLUG_LENGTH && SAFE_SEGMENT.test(slug);
}

/**
 * Slugs that are already served by something other than the `[slug]` page.
 * Computed once: the route and legacy maps are static for the life of a build.
 */
const KNOWN_UNREACHABLE = new Set(unreachableContentSlugs());

/**
 * Whether a rename source is worth asking the database about, and can be served.
 *
 * A coded route, a legacy path and a copy-region slice cannot be a CMS page.
 * The shape check rejects assets and scanner paths before a query. This is the
 * one source rule: the proxy and the server link check both call it, so the
 * editor cannot be told an old URL works when the proxy would never redirect
 * it.
 */
export function isContentRedirectSource(slug: string): boolean {
  return isSafeContentSlug(slug) && !KNOWN_UNREACHABLE.has(slug) && !isCopyRegionSlug(slug);
}

/**
 * The slug worth resolving from a request path, or null when the path cannot be
 * a renamed CMS page.
 *
 * Only one segment is a CMS page. A deeper path belongs to a coded route, and a
 * path with a file extension is an asset.
 */
export function contentRedirectSlug(pathname: string): string | null {
  if (!pathname.startsWith('/')) return null;
  const slug = pathname.slice(1);
  if (!slug || slug.includes('/')) return null;
  return isContentRedirectSource(slug) ? slug : null;
}

/**
 * Turn the database's redirect answer into a path this site will serve.
 *
 * The database already refuses to return a destination that is unpublished or
 * embargoed. This is the second half: a destination that is shadowed by a coded
 * route, a legacy redirect, or a copy-region slice is not a page the public
 * route can render, so following it would turn an old URL into a different dead
 * end. A destination that is not a single safe segment is an open redirect.
 * Returning `null` leaves the request on its normal Not Found instead.
 *
 * `source` is compared to the destination as well. A row whose old slug equals
 * its new one is not a rename, and a self-redirect is a loop.
 */
export function redirectDestinationFor(
  source: string,
  destination: string | null | undefined
): string | null {
  const target = destination?.trim() ?? '';
  if (!target || target === source) return null;
  if (!isSafeContentSlug(target)) return null;
  if (isCopyRegionSlug(target) || describeSlugConflict(target)) return null;
  return target;
}

export type ContentRedirectLookup = { ok: true; destination: string | null } | { ok: false };

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/**
 * Ask the database for a live destination for `slug`.
 *
 * The middleware cannot use the supabase-js server client: it runs on the Edge
 * runtime, and the cookie-aware client exists for auth. This is a plain PostgREST
 * call to the one public RPC, with the publishable key. The response is a slug,
 * never a URL, and `redirectDestinationFor` validates it before a caller builds
 * a location from it.
 *
 * `ok: false` means the answer could not be read (network, HTTP error, malformed
 * body). The caller must not cache that as "no redirect": a transient failure
 * would then outlive the failure. A successful `null` is a real answer and may
 * be cached.
 */
export async function fetchContentRedirect(
  slug: string,
  { url, key, fetchImpl = fetch }: { url: string; key: string; fetchImpl?: FetchLike }
): Promise<ContentRedirectLookup> {
  if (!url || !key) return { ok: false };

  try {
    const response = await fetchImpl(
      `${url.replace(/\/+$/, '')}/rest/v1/rpc/resolve_content_redirect`,
      {
        method: 'POST',
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ p_slug: slug }),
        cache: 'no-store',
      }
    );
    if (!response.ok) return { ok: false };
    const data: unknown = await response.json();
    return {
      ok: true,
      destination: redirectDestinationFor(slug, typeof data === 'string' ? data : null),
    };
  } catch {
    return { ok: false };
  }
}
