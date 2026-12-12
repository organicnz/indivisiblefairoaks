/**
 * The public news feed.
 *
 * `/news` and `/newsletters` have always been readers you have to visit. A feed
 * is the other half of a news surface: a reader app polls one URL and tells the
 * chapter's supporters when a story or a bulletin lands, without an account, an
 * email address or a second copy of the content.
 *
 * This module is the one place that decides what an item is and how the two
 * documents are written:
 *
 *   - **RSS 2.0** at `/news/feed.xml` — the format every reader app and most
 *     news aggregators accept.
 *   - **JSON Feed 1.1** at `/news/feed.json` — the same items for modern
 *     clients, with no XML parsing.
 *
 * One item list feeds both, and it is built from the *same* cached reads that
 * render `/news` and `/newsletters`. There is no second content type and no
 * second publish path: a post that appears on `/news` appears here, and a
 * bulletin that appears on `/newsletters` appears here too.
 *
 * The feed carries the title and the authored summary only. It is not a
 * full-text feed: a reader who wants the story follows the link to the page,
 * which is where the images, revisions and reading controls live.
 */

/** The newest items a feed carries. A reader does not need the whole archive. */
export const NEWS_FEED_LIMIT = 50;

export interface NewsFeedPostSource {
  id: number | string;
  title: string;
  slug: string;
  excerpt: string | null;
  published_at: string | null;
  created_at: string | null;
}

export interface NewsFeedNewsletterSource {
  title: string;
  slug: string;
  description: string | null;
  published_at: string | null;
}

/** One entry in both documents, with an absolute URL and a normalized date. */
export interface NewsFeedItem {
  /**
   * Stable identity, not the URL. A slug can be edited, and both RSS `<guid>`
   * and JSON Feed `id` are supposed to be permanent: deriving the identity
   * from the link makes every reader show a renamed story as new and drop the
   * old entry.
   */
  id: string;
  title: string;
  url: string;
  /** ISO 8601, or null when the row carries no readable date. */
  publishedAt: string | null;
  /** The authored excerpt/description, or an empty string. */
  summary: string;
}

export interface NewsFeedMeta {
  title: string;
  /** The archive page a reader starts from. */
  homeUrl: string;
  /** This document's own absolute URL, for `atom:link rel="self"`. */
  feedUrl: string;
  description: string;
}

export interface BuildFeedItemsInput {
  posts: readonly NewsFeedPostSource[];
  newsletters: readonly NewsFeedNewsletterSource[];
  /** Any absolute origin; a trailing slash is tolerated. */
  siteUrl: string;
}

function normalizeOrigin(value: string): string {
  return value.replace(/\/+$/, '');
}

/** Epoch milliseconds for a stored timestamp, or null when it is unusable. */
function parseTime(value: string | null | undefined): number | null {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}

/**
 * Deterministic code-unit order.
 *
 * `localeCompare` follows the host's default locale, so two runs on different
 * machines could order two rows with the same timestamp differently. A feed's
 * item order should not depend on where it was built.
 */
function compareUrls(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** RFC 822/1123, the date form RSS 2.0 requires. */
function rfc822Date(value: string | null | undefined): string | null {
  const time = parseTime(value);
  return time === null ? null : new Date(time).toUTCString();
}

/**
 * The one item list. Newest first; an undated row (a legacy bulletin, or one
 * saved before the publication field existed) sorts after every dated row
 * rather than claiming to be the newest thing the chapter ever wrote.
 *
 * A row with no title or no slug is dropped: it has no readable headline or no
 * link, and either would put a broken item in a reader's list forever.
 */
export function buildNewsFeedItems({
  posts,
  newsletters,
  siteUrl,
}: BuildFeedItemsInput): NewsFeedItem[] {
  const origin = normalizeOrigin(siteUrl);
  const dated: Array<{ item: NewsFeedItem; time: number | null }> = [];

  for (const post of posts) {
    // `title` and `slug` are NOT NULL columns, so they are required here. The
    // optional fields below are the ones the schema allows to be absent.
    const title = post.title.trim();
    const slug = post.slug.trim();
    if (!title || !slug) continue;
    // A post may be published without an explicit date (it is visible
    // immediately); its creation time is the honest fallback.
    const time = parseTime(post.published_at) ?? parseTime(post.created_at);
    const url = `${origin}/${slug}`;
    dated.push({
      time,
      item: {
        // The row id is permanent; the slug is editable in the content editor.
        id: `post:${post.id}`,
        title,
        url,
        publishedAt: time === null ? null : new Date(time).toISOString(),
        summary: post.excerpt?.trim() ?? '',
      },
    });
  }

  for (const newsletter of newsletters) {
    const title = newsletter.title.trim();
    // The slug is the table's primary key.
    const slug = newsletter.slug.trim();
    if (!title || !slug) continue;
    const time = parseTime(newsletter.published_at);
    const url = `${origin}/newsletters/${slug}`;
    dated.push({
      time,
      item: {
        // A bulletin's slug is its primary key, so it is the row identity.
        id: `newsletter:${slug}`,
        title,
        url,
        publishedAt: time === null ? null : new Date(time).toISOString(),
        summary: newsletter.description?.trim() ?? '',
      },
    });
  }

  dated.sort((a, b) => {
    if (a.time !== null && b.time !== null) {
      if (a.time !== b.time) return b.time - a.time;
      // Two rows can share a timestamp (a post and a bulletin published in the
      // same minute). The URL is unique, so the order is stable between runs.
      return compareUrls(a.item.url, b.item.url);
    }
    if (a.time !== null) return -1;
    if (b.time !== null) return 1;
    return compareUrls(a.item.url, b.item.url);
  });

  return dated.slice(0, NEWS_FEED_LIMIT).map(({ item }) => item);
}

/**
 * The channel metadata both documents share.
 *
 * `format` changes only the self URL: the feed advertises the file it actually
 * is, which is what lets a reader show "subscribed to the feed at this URL"
 * without guessing.
 */
export function buildNewsFeedMeta({
  siteName,
  siteUrl,
  format,
}: {
  siteName: string;
  siteUrl: string;
  format: 'rss' | 'json';
}): NewsFeedMeta {
  const origin = normalizeOrigin(siteUrl);
  return {
    title: `${siteName}: news and bulletins`,
    homeUrl: `${origin}/news`,
    feedUrl: `${origin}/news/feed.${format === 'json' ? 'json' : 'xml'}`,
    description: `Chapter news, statements and monthly bulletins from ${siteName}.`,
  };
}

/**
 * The characters XML 1.0 allows, narrowed to the ones text can carry.
 *
 * A title copied from a word processor can carry a vertical tab or a NUL. Those
 * are not harmless: an XML parser rejects the whole document, so one dirty row
 * would take the feed down for every reader. They are removed rather than
 * encoded, because XML has no character reference for them.
 *
 * The test is over code points, not UTF-16 units, so an emoji outside the BMP
 * stays whole. A surrogate pair is a valid XML character; a lone surrogate is
 * not, and no authoring field produces one.
 */
function stripInvalidXmlChars(value: string): string {
  let clean = '';
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    // Tab, line feed and carriage return are the only C0 controls XML keeps.
    if (code === 0x09 || code === 0x0a || code === 0x0d) {
      clean += char;
      continue;
    }
    if (code >= 0x20 && code !== 0xfffe && code !== 0xffff) clean += char;
  }
  return clean;
}

/** XML text escaping. The ampersand is replaced first, or it would double-encode. */
export function escapeXml(value: string): string {
  return stripInvalidXmlChars(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * The RSS 2.0 document.
 *
 * `lastBuildDate` is the newest item's date rather than the render time. A feed
 * whose build date moves on every request tells every reader that something
 * changed when nothing did, and it cannot be cached honestly.
 */
export function buildRssFeed(items: readonly NewsFeedItem[], meta: NewsFeedMeta): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    `    <title>${escapeXml(meta.title)}</title>`,
    `    <link>${escapeXml(meta.homeUrl)}</link>`,
    `    <description>${escapeXml(meta.description)}</description>`,
    '    <language>en-us</language>',
    `    <atom:link href="${escapeXml(meta.feedUrl)}" rel="self" type="application/rss+xml" />`,
  ];

  const newest = items.find((item) => item.publishedAt);
  const lastBuild = rfc822Date(newest?.publishedAt);
  if (lastBuild) lines.push(`    <lastBuildDate>${lastBuild}</lastBuildDate>`);

  for (const item of items) {
    lines.push(
      '    <item>',
      `      <title>${escapeXml(item.title)}</title>`,
      `      <link>${escapeXml(item.url)}</link>`,
      `      <guid isPermaLink="false">${escapeXml(item.id)}</guid>`
    );
    const published = rfc822Date(item.publishedAt);
    if (published) lines.push(`      <pubDate>${published}</pubDate>`);
    if (item.summary) lines.push(`      <description>${escapeXml(item.summary)}</description>`);
    lines.push('    </item>');
  }

  lines.push('  </channel>', '</rss>', '');
  return lines.join('\n');
}

/**
 * The JSON Feed 1.1 document.
 *
 * `content_text` is required by the specification, so an item with no authored
 * summary falls back to its title rather than emitting an invalid item. The
 * feed does not publish full text, and `summary` is present only when the
 * author wrote one.
 */
export function buildJsonFeed(items: readonly NewsFeedItem[], meta: NewsFeedMeta): string {
  const feed = {
    version: 'https://jsonfeed.org/version/1.1',
    title: meta.title,
    home_page_url: meta.homeUrl,
    feed_url: meta.feedUrl,
    description: meta.description,
    language: 'en-US',
    items: items.map((item) => ({
      id: item.id,
      url: item.url,
      title: item.title,
      ...(item.summary ? { summary: item.summary } : {}),
      content_text: item.summary || item.title,
      ...(item.publishedAt ? { date_published: item.publishedAt } : {}),
    })),
  };

  return `${JSON.stringify(feed, null, 2)}\n`;
}

/** One cache rule for both documents, so the two cannot drift. */
export const NEWS_FEED_CACHE_CONTROL =
  'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400';
