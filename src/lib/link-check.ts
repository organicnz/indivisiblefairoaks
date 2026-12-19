import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import { PRODUCTION_SITE_URL, SITE_URL } from '@/config/site';
import { unreachableContentSlugs } from '@/lib/content';
import {
  type BrokenLinkReport,
  brokenInternalLinks,
  brokenLinkError,
  type InternalLink,
  type LinkAttachment,
  normalizeHost,
  normalizeSitePath,
  slugFromPath,
} from '@/lib/content-links';
import { isContentRedirectSource, redirectDestinationFor } from '@/lib/content-redirects';
import { publicEnv } from '@/lib/public-env';
import type { Database } from '@/types/supabase';

/**
 * The link rule, enforced on the server.
 *
 * The React editors run the same rule through `checkContentLinks`, so the banner
 * names the destinations before a write. That is a convenience, not the
 * guarantee: a server action, an API client or a future surface can call the
 * write directly. This module is the guarantee those paths use. It reads the
 * known slugs itself and checks the body plus the bulletin's PDF and archive
 * destinations, including an internal upload that the body never anchors.
 *
 * It is not a second rule. `brokenInternalLinks` is the pure comparison; this
 * module only supplies the slug set, the hosts and the file existence answers.
 * The editors' banner and the server's refusal therefore name the same links.
 */

const SLUG_PAGE_SIZE = 1000;
/** A guard, not a limit: 20k published rows is far past this site's size. */
const MAX_SLUG_PAGES = 20;

const STORAGE_PUBLIC_PREFIX = '/storage/v1/object/public/media/';

export type LinkCheckClient = SupabaseClient<Database>;

/**
 * The media object path when the URL is one of our public uploads.
 *
 * `getStorageUrl` writes `<supabase-url>/storage/v1/object/public/media/…`.
 * The configured URL may carry a base path (the self-hosted gateway serves the
 * API under `/api/supabase`), so the storage prefix is compared after that
 * path rather than at the start of the pathname. That object is what an
 * editor's upload produced, so its existence is the answer to "is this dead";
 * the site has no route that would 404 for us.
 */
function storageObjectPath(value: string): string | null {
  const base = supabaseBase();
  if (!base) return null;
  const host = normalizeHost(base.hostname);
  if (!host) return null;
  try {
    const url = new URL(value);
    if (normalizeHost(url.hostname) !== host) return null;
    const basePath = base.pathname.replace(/\/+$/, '');
    const prefix = `${basePath}${STORAGE_PUBLIC_PREFIX}`;
    if (!url.pathname.startsWith(prefix)) return null;
    let objectPath: string;
    try {
      objectPath = decodeURIComponent(url.pathname.slice(prefix.length));
    } catch {
      return null;
    }
    if (!objectPath || objectPath.includes('..')) return null;
    return objectPath;
  } catch {
    return null;
  }
}

export type LinkCheckResult =
  | { success: true; data: BrokenLinkReport }
  | { success: false; error: string };

/** What the gate allows, refuses, or could not decide. */
export type LinkGateResult =
  | { ok: true }
  /** The report named missing destinations and no override was given. */
  | { ok: false; kind: 'refused'; error: string }
  /** The check itself could not run, so the write must not proceed. */
  | { ok: false; kind: 'unreadable'; error: string };

export interface LinkGateInput {
  body: string | null | undefined;
  /** The final stored status of the write. A draft is never checked. */
  status: 'publish' | 'draft';
  /**
   * The author's one explicit escape hatch. Only a literal `true` counts: an
   * omitted field, `false` or the string "true" leaves the rule in force.
   */
  allowBrokenLinks?: boolean;
  /** The document being written, so a page that links to itself is not broken. */
  ownSlug?: string;
  /** Destinations printed into a bulletin but never anchored in its body. */
  attachments?: readonly LinkAttachment[];
  /** The verb in the refusal sentence: a saved row or a sent email. */
  write?: 'save' | 'send';
}

/**
 * The one publish gate.
 *
 * Every write that can put a body on the site calls this and nothing else:
 * `saveContent` and `setContentStatus` for pages and posts, `saveNewsletter` in
 * `src/lib/newsletter-write.ts` for both the bulletin action and API route, and
 * the two broadcast sends. It owns the four
 * decisions in one place so a caller cannot keep three of them and forget the
 * fourth:
 *
 * 1. A draft is not checked. Its links may point at pages still being written.
 * 2. A live body is compared against the known slugs and the attachments.
 * 3. A read failure refuses the write; an unverified body must not go live.
 * 4. A broken destination refuses unless the caller passed literal `true`.
 *
 * `kind` separates the author's decision from the checker's failure. The
 * bulletin API answers 422 for the first and 500 for the second, so a caller
 * can keep its status codes without repeating the rule.
 *
 * Bulletin callers construct their PDF/archive destinations and gate options
 * through `src/lib/newsletter-links.ts`; this module still owns the scan,
 * lookup, override decision, refusal copy and gate result.
 */
export async function enforceContentLinks(
  adminClient: LinkCheckClient,
  { body, status, allowBrokenLinks, ownSlug = '', attachments = [], write = 'save' }: LinkGateInput
): Promise<LinkGateResult> {
  if (status !== 'publish') return { ok: true };

  const check = await checkContentLinksWithClient(adminClient, body ?? '', ownSlug, attachments);
  if (!check.success) return { ok: false, kind: 'unreadable', error: check.error };
  if (check.data.broken.length > 0 && allowBrokenLinks !== true) {
    return { ok: false, kind: 'refused', error: brokenLinkError(check.data, write) };
  }
  return { ok: true };
}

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

function supabaseBase(): URL | null {
  try {
    return new URL(publicEnv.NEXT_PUBLIC_SUPABASE_URL);
  } catch {
    return null;
  }
}

/** A path a browser would resolve against this site, or `null` when it is not ours. */
function attachmentSitePath(value: string, hosts: readonly string[]): string | null {
  const href = value.trim();
  if (!href) return null;

  // Protocol-relative first: `//other.example/file.pdf` is an external URL, not
  // a root-relative path with an empty segment.
  if (href.startsWith('//') || /^https?:\/\//i.test(href)) {
    try {
      const url = new URL(href.startsWith('//') ? `https:${href}` : href);
      if (!hosts.some((host) => normalizeHost(host) === normalizeHost(url.hostname))) return null;
      return normalizeSitePath(url.pathname);
    } catch {
      return null;
    }
  }

  return href.startsWith('/') ? normalizeSitePath(href) : null;
}

/**
 * Whether a public file is present in the deployed `public/` tree.
 *
 * `null` means the path cannot be compared here (an escape or a percent-encoded
 * name), and the caller leaves it alone rather than calling a page broken.
 */
function publicFileExists(path: string): boolean | null {
  if (path.includes('..') || path.includes('%')) return null;
  try {
    const file = join(process.cwd(), 'public', path.replace(/^\/+/, ''));
    // A directory is not a downloadable issue. `existsSync` alone would call
    // one present and let a dead PDF path through.
    return existsSync(file) && statSync(file).isFile();
  } catch {
    return null;
  }
}

/**
 * Whether a public media object is present.
 *
 * A read failure is returned as an error, not as `false`: the caller must not
 * send the email, and it must not claim the author deleted a file it never saw.
 */
type StorageLookup = { ok: true; exists: boolean } | { ok: false; error: string };

async function storageObjectExists(
  adminClient: LinkCheckClient,
  objectPath: string
): Promise<StorageLookup> {
  const slash = objectPath.lastIndexOf('/');
  const folder = slash === -1 ? '' : objectPath.slice(0, slash);
  const name = slash === -1 ? objectPath : objectPath.slice(slash + 1);
  const { data, error } = await adminClient.storage
    .from('media')
    .list(folder, { limit: 1, search: name });
  // A storage outage is not evidence that the file is present. The send must
  // not leave when its one internal upload could not be verified.
  if (error) return { ok: false, error: `Could not check links: ${error.message}` };
  return { ok: true, exists: (data ?? []).some((item) => item.name === name) };
}

/**
 * Whether the redirect table is absent rather than unreadable.
 *
 * The migration is additive, and the app can reach a database that predates it
 * during a deploy window. In that state there are no aliases to accept, so the
 * answer is the known-slug set without them — not a failed check that would
 * stop every publish. A permission, connection or query error still fails
 * closed; only the two "relation is not there" answers are read this way.
 */
function isMissingRedirectTable(error: { code?: string; message?: string }): boolean {
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  return /content_redirects.*(does not exist|schema cache)/i.test(error.message ?? '');
}

async function readKnownSlugs(
  adminClient: LinkCheckClient,
  ownSlug: string
): Promise<{ ok: true; known: Set<string> } | { ok: false; error: string }> {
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
    if (error) return { ok: false, error: `Could not check links: ${error.message}` };

    const rows = data ?? [];
    for (const row of rows) {
      if (row.slug) known.add(row.slug);
    }
    if (rows.length < SLUG_PAGE_SIZE) break;
  }

  /*
   * An old slug with a live redirect is a working link, not a broken one. Read
   * the mapping with the admin client (the table is service-only), and accept a
   * source only when its destination is a page this check already knows: a
   * redirect to a draft still lands on Not Found, and calling it fine would
   * hide the dead end the author can see.
   */
  for (let page = 0; page < MAX_SLUG_PAGES; page += 1) {
    const { data, error } = await adminClient
      .from('content_redirects')
      .select('source_slug, destination_slug')
      .order('source_slug', { ascending: true })
      .range(page * SLUG_PAGE_SIZE, page * SLUG_PAGE_SIZE + SLUG_PAGE_SIZE - 1);
    if (error) {
      if (isMissingRedirectTable(error)) break;
      return { ok: false, error: `Could not check links: ${error.message}` };
    }

    const rows = data ?? [];
    for (const row of rows) {
      if (
        isContentRedirectSource(row.source_slug) &&
        row.destination_slug &&
        known.has(row.destination_slug) &&
        redirectDestinationFor(row.source_slug, row.destination_slug)
      ) {
        known.add(row.source_slug);
      }
    }
    if (rows.length < SLUG_PAGE_SIZE) break;
  }

  return { ok: true, known };
}

/**
 * The attachments that point at a missing internal destination.
 *
 * `checked` counts the attachments this rule understood, so the report's
 * arithmetic includes them. External hosts are out of scope, exactly as they
 * are for a body link; the check answers "does this site have the page or
 * file", not "is this URL reachable".
 */
async function brokenAttachments(
  adminClient: LinkCheckClient,
  attachments: readonly LinkAttachment[],
  known: ReadonlySet<string>,
  hosts: readonly string[]
): Promise<{ ok: true; links: InternalLink[]; checked: number } | { ok: false; error: string }> {
  const links: InternalLink[] = [];
  let checked = 0;

  for (const attachment of attachments) {
    const value = attachment.url?.trim() ?? '';
    if (!value) continue;

    const objectPath = storageObjectPath(value);
    if (objectPath) {
      checked += 1;
      const lookup = await storageObjectExists(adminClient, objectPath);
      if (!lookup.ok) return lookup;
      if (!lookup.exists) {
        let path = value;
        try {
          path = new URL(value).pathname;
        } catch {
          // The URL parsed enough to yield an object path; keep the raw value.
        }
        links.push({ href: value, text: attachment.label, path });
      }
      continue;
    }

    const path = attachmentSitePath(value, hosts);
    if (!path || path === '/') continue;

    if (path.startsWith('/uploads/') || /\.[a-z0-9]{1,8}$/i.test(path)) {
      const exists = publicFileExists(path);
      if (exists === null) continue;
      checked += 1;
      if (!exists) links.push({ href: value, text: attachment.label, path });
      continue;
    }

    const slug = slugFromPath(path);
    if (slug === null || slug === '') continue;
    checked += 1;
    if (!known.has(slug)) links.push({ href: value, text: attachment.label, path });
  }

  return { ok: true, links, checked };
}

/**
 * The full server rule: body anchors plus the email's PDF and archive URLs.
 *
 * A read failure returns `success: false`. Callers refuse the write rather than
 * writing a body the server could not compare; an email cannot be corrected
 * after it leaves.
 */
export async function checkContentLinksWithClient(
  adminClient: LinkCheckClient,
  body: string,
  ownSlug = '',
  attachments: readonly LinkAttachment[] = []
): Promise<LinkCheckResult> {
  const slugs = await readKnownSlugs(adminClient, ownSlug);
  if (!slugs.ok) return { success: false, error: slugs.error };

  const hosts = siteHosts();
  const report = brokenInternalLinks(body, {
    knownSlugs: slugs.known,
    siteHosts: hosts,
  });
  const extra = await brokenAttachments(adminClient, attachments, slugs.known, hosts);
  if (!extra.ok) return { success: false, error: extra.error };

  // A body link and the PDF field can name the same destination. The author
  // fixes it once, so collapse them by path and keep the first label.
  const byPath = new Map<string, InternalLink>();
  for (const link of [...report.broken, ...extra.links]) {
    if (!byPath.has(link.path)) byPath.set(link.path, link);
  }

  return {
    success: true,
    data: {
      broken: [...byPath.values()],
      checked: report.checked + extra.checked,
    },
  };
}
