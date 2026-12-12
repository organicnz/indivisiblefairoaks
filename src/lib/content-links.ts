/**
 * The internal-link rule for an authored body, in one pure module.
 *
 * A CMS page links to other pages by path (`/voter-info`) or by absolute URL on
 * this site. Neither is verified anywhere: the sanitizer keeps a root-relative
 * href whatever it says, and the public route renders whatever the row holds.
 * So a link to a page that was renamed, deleted or never published stays in the
 * document and 404s for every reader, and nothing in the editor said so.
 *
 * This module answers one question about a body: which of its site links point
 * at a page that does not exist? It is pure and imports nothing, so the rule can
 * be unit-tested and read without the sanitizer or a database in the way.
 *
 * ## What it deliberately does not answer
 *
 * - **Whether the destination is a *published CMS row*.** That needs the slug
 *   set, which the caller supplies. A coded route (`/news`) is known as well,
 *   because it is a real page — `unreachableContentSlugs()` already names every
 *   route and legacy path.
 * - **Deep paths.** `/newsletters/spring-2026` is a coded route with its own
 *   slug rules, not a `content` row. Only a single-segment path is the CMS
 *   surface this check can speak about, so a deeper path is left alone rather
 *   than guessed at.
 * - **Off-site links.** An external host is a different question (dead links,
 *   spelling) and answering it would need a request per link.
 */

/** One link in the body that points at this site. */
export interface InternalLink {
  /** The href exactly as the author stored it. */
  href: string;
  /** The words the reader clicks, for the list the author sees. */
  text: string;
  /** The normalized single-segment path, e.g. `/voter-info`. */
  path: string;
}

export interface BrokenLinkReport {
  /** Distinct site links whose page does not exist. */
  broken: InternalLink[];
  /** Distinct site links the check understood. */
  checked: number;
}

/** A label longer than this is the author's paragraph, not a link name. */
const MAX_LINK_TEXT = 80;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  apos: "'",
  gt: '>',
  lt: '<',
  nbsp: ' ',
  quot: '"',
  '#39': "'",
  '#x27': "'",
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, name: string) => {
    return NAMED_ENTITIES[name.toLowerCase()] ?? match;
  });
}

/**
 * A host with `www.` and a trailing dot removed, so `www.example.org` and
 * `example.org` are one site. An authored link that is right by one spelling
 * and wrong by another is not a mistake worth reporting.
 */
export function normalizeHost(host: string): string {
  return host
    .trim()
    .toLowerCase()
    .replace(/\.$/, '')
    .replace(/^www\./, '');
}

/** The clickable words, as text, without tags or entities. */
function readableText(html: string): string {
  const text = decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > MAX_LINK_TEXT ? `${text.slice(0, MAX_LINK_TEXT - 1)}…` : text;
}

/**
 * The site path an href resolves to, or `null` when it is not ours.
 *
 * Absolute and protocol-relative URLs are parsed with `URL`, so the host is the
 * one a browser resolves rather than a regex's idea of it. A relative path that
 * does not start with `/` is left alone: it resolves against the current page,
 * and the authored body does not know which page that is.
 */
function sitePathFromHref(href: string, siteHosts: ReadonlySet<string>): string | null {
  const value = href.trim();
  if (!value || value.startsWith('#')) return null;
  if (/^(mailto|tel|sms|javascript|data):/i.test(value)) return null;

  let path: string;
  if (value.startsWith('//') || /^https?:\/\//i.test(value)) {
    let url: URL;
    try {
      url = new URL(value.startsWith('//') ? `https:${value}` : value);
    } catch {
      return null;
    }
    if (!siteHosts.has(normalizeHost(url.hostname))) return null;
    path = url.pathname;
  } else if (value.startsWith('/')) {
    path = value;
  } else {
    return null;
  }

  path = path.split(/[?#]/)[0] ?? '';
  if (path.length > 1) path = path.replace(/\/+$/, '');
  if (path === '') path = '/';
  // `URL.pathname` is percent-encoded and an authored slug is not, so an escape
  // in the path is something this rule cannot compare. Leave it alone.
  if (path.includes('%')) return null;
  return path;
}

/**
 * The slug of a single-segment path, `''` for the homepage, or `null` when the
 * path is deeper than one segment.
 *
 * The case is kept. The public route matches `content.slug` with an equality
 * filter, which is case-sensitive, so `/About` really does land on the soft 404.
 * Folding it to `about` here would hide a link that is broken on the site.
 */
function slugFromPath(path: string): string | null {
  if (path === '/') return '';
  const segments = path.split('/').filter(Boolean);
  if (segments.length !== 1) return null;
  return segments[0] ?? null;
}

/**
 * Every distinct site link in the body, in document order.
 *
 * Duplicates collapse to the first occurrence, because the author needs to fix
 * a destination once, not once per link that shares it.
 */
export function collectInternalLinks(html: string, siteHosts: readonly string[]): InternalLink[] {
  const hosts = new Set(siteHosts.map(normalizeHost).filter(Boolean));
  const links: InternalLink[] = [];
  const seen = new Set<string>();

  // A commented-out anchor is not a link, and an attribute named `href` is not
  // `data-href`: the whitespace before the name is what tells them apart.
  const source = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const anchor of source.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)) {
    const hrefMatch = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(
      anchor[1] ?? ''
    );
    if (!hrefMatch) continue;
    const href = decodeEntities((hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? '').trim());
    if (!href) continue;

    const sitePath = sitePathFromHref(href, hosts);
    if (sitePath === null) continue;
    const slug = slugFromPath(sitePath);
    if (slug === null) continue;

    const path = slug === '' ? '/' : `/${slug}`;
    if (seen.has(path)) continue;
    seen.add(path);
    links.push({ href, text: readableText(anchor[2] ?? '') || path, path });
  }

  return links;
}

/**
 * The site links in `html` whose page is not in `knownSlugs`.
 *
 * `knownSlugs` is every path that already resolves: the published rows, plus
 * every coded route and legacy redirect (`unreachableContentSlugs()`). The
 * homepage is always known. A link is reported when its slug is in neither, and
 * the report is the reason to stop a publish — the author can fix the link or
 * publish anyway.
 */
export function brokenInternalLinks(
  html: string,
  {
    knownSlugs,
    siteHosts,
  }: {
    knownSlugs: Iterable<string>;
    siteHosts: readonly string[];
  }
): BrokenLinkReport {
  const known = new Set(Array.from(knownSlugs, (slug) => slug.trim()).filter(Boolean));
  const links = collectInternalLinks(html, siteHosts);
  return {
    broken: links.filter((link) => link.path !== '/' && !known.has(link.path.slice(1))),
    checked: links.length,
  };
}
