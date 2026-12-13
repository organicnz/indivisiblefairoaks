import type { ContentRedirectLookup } from '@/lib/content-redirects';

type Lookup = (slug: string) => Promise<ContentRedirectLookup>;

/**
 * A small per-instance cache in front of the redirect RPC.
 *
 * Every one-segment request reaches this middleware, so an uncached lookup on
 * each of them would turn a static page into a database round trip. The cache
 * is deliberately short-lived. A positive entry is a destination; a negative
 * entry means "this is a live page or an unknown path". Either can become wrong
 * within seconds of an editor saving:
 *
 *   - a renamed page's old slug may still have a cached miss;
 *   - a page recreated at an old slug may still have a cached redirect.
 *
 * A failed lookup is never cached. It is not an answer, and caching it would
 * turn a transient outage into additional seconds of Not Found after recovery.
 */
export function createContentRedirectLookup({
  read,
  now = Date.now,
  ttlMs = 2_000,
  maxSize = 500,
}: {
  read: Lookup;
  now?: () => number;
  ttlMs?: number;
  maxSize?: number;
}): (slug: string) => Promise<string | null> {
  const cache = new Map<string, { destination: string | null; expires: number }>();

  return async (slug) => {
    const at = now();
    const cached = cache.get(slug);
    if (cached && cached.expires > at) return cached.destination;

    let result: ContentRedirectLookup;
    try {
      result = await read(slug);
    } catch {
      // The read adapter already catches its own failures; this keeps a future
      // adapter from turning a redirect into a 500 for the whole page.
      return null;
    }
    if (!result.ok) return null;

    if (cache.size >= maxSize) {
      const oldest = cache.keys().next();
      if (!oldest.done) cache.delete(oldest.value);
    }
    cache.set(slug, { destination: result.destination, expires: at + ttlMs });
    return result.destination;
  };
}
