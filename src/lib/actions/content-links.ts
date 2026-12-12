'use server';

import { PRODUCTION_SITE_URL, SITE_URL } from '@/config/site';
import { requireAdmin } from '@/lib/admin-auth';
import { unreachableContentSlugs } from '@/lib/content';
import { type BrokenLinkReport, brokenInternalLinks } from '@/lib/content-links';

/** PostgREST caps a response; the slug set is read in pages under that cap. */
const SLUG_PAGE_SIZE = 1000;
/** A guard, not a limit: 20k published rows is far past this site's size. */
const MAX_SLUG_PAGES = 20;

export type ContentLinkCheck =
  | { success: true; data: BrokenLinkReport }
  | { success: false; error: string };

/**
 * The hosts a link may use to mean "this site".
 *
 * Both the build's own origin and the production apex: a staging build authors
 * the same content, and a link written against production is still a link to a
 * page we can check. `www.` is normalized inside the rule.
 */
function siteHosts(): string[] {
  const hosts = new Set<string>();
  for (const origin of [SITE_URL, PRODUCTION_SITE_URL]) {
    try {
      hosts.add(new URL(origin).hostname);
    } catch {
      // A misconfigured origin must not break the check; the other one stands.
    }
  }
  return [...hosts];
}

/**
 * Which site links in this body point at a page that does not exist.
 *
 * The known set is read through the admin client rather than cached: this runs
 * once per publish press, and a stale set would report a page the author just
 * published as missing. Rows are read regardless of their publication date, so
 * a link to a scheduled post is not called broken — it will resolve.
 *
 * `ownSlug` is the document being published. It is added to the known set
 * because this check runs *before* the write: a page that links to itself is
 * not broken, and the row it will live at is not published yet. Any other draft
 * slug stays missing, which is correct — nothing links to a page that has no URL.
 *
 * Returns `success: false` rather than an empty report when the read fails. The
 * caller publishes anyway and tells the author the check did not run; an empty
 * report would claim the links are fine when nothing was compared.
 */
export async function checkContentLinks(body: string, ownSlug = ''): Promise<ContentLinkCheck> {
  const { adminClient } = await requireAdmin();

  const known = new Set(unreachableContentSlugs());
  const own = ownSlug.trim();
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(own)) known.add(own);
  for (let page = 0; page < MAX_SLUG_PAGES; page += 1) {
    const { data, error } = await adminClient
      .from('content')
      .select('slug')
      .eq('status', 'publish')
      // Offset pages need one unique tiebreaker, or rows can be skipped or
      // repeated between requests.
      .order('id', { ascending: true })
      .range(page * SLUG_PAGE_SIZE, page * SLUG_PAGE_SIZE + SLUG_PAGE_SIZE - 1);
    if (error) return { success: false, error: `Could not check links: ${error.message}` };

    const rows = data ?? [];
    for (const row of rows) {
      if (row.slug) known.add(row.slug);
    }
    if (rows.length < SLUG_PAGE_SIZE) break;
  }

  return {
    success: true,
    data: brokenInternalLinks(body, { knownSlugs: known, siteHosts: siteHosts() }),
  };
}
