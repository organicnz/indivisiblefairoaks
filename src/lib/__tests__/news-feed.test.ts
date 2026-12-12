// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  buildJsonFeed,
  buildNewsFeedItems,
  buildNewsFeedMeta,
  buildRssFeed,
  escapeXml,
  NEWS_FEED_LIMIT,
  type NewsFeedItem,
} from '@/lib/news-feed';

const ORIGIN = 'https://example.org';

function post(overrides: Partial<Parameters<typeof buildNewsFeedItems>[0]['posts'][number]> = {}) {
  return {
    id: 1,
    title: 'A post',
    slug: 'a-post',
    excerpt: null,
    published_at: '2026-03-01T00:00:00.000Z',
    created_at: '2026-02-01T00:00:00.000Z',
    ...overrides,
  };
}

function newsletter(
  overrides: Partial<Parameters<typeof buildNewsFeedItems>[0]['newsletters'][number]> = {}
) {
  return {
    title: 'A bulletin',
    slug: 'a-bulletin',
    description: 'The bulletin summary.',
    published_at: '2026-02-01T00:00:00.000Z',
    ...overrides,
  };
}

function item(overrides: Partial<NewsFeedItem> = {}): NewsFeedItem {
  return {
    id: 'post:1',
    title: 'A post',
    url: `${ORIGIN}/a-post`,
    publishedAt: '2026-03-01T00:00:00.000Z',
    summary: 'A summary.',
    ...overrides,
  };
}

describe('buildNewsFeedItems', () => {
  it('merges posts and bulletins newest first, with an undated row last', () => {
    const items = buildNewsFeedItems({
      siteUrl: `${ORIGIN}/`,
      posts: [
        post({ id: 1, title: 'Newer post', slug: 'newer' }),
        // No publication date: the creation time is the honest fallback.
        post({
          id: 2,
          title: 'Older post',
          slug: 'older',
          published_at: null,
          created_at: '2026-01-01T00:00:00.000Z',
        }),
        // Neither date is readable, so this row is undated.
        post({
          id: 3,
          title: 'Undated post',
          slug: 'undated',
          published_at: null,
          created_at: 'not-a-date',
        }),
      ],
      newsletters: [newsletter({ title: 'February bulletin', slug: 'february' })],
    });

    expect(items.map((entry) => entry.url)).toEqual([
      `${ORIGIN}/newer`,
      `${ORIGIN}/newsletters/february`,
      `${ORIGIN}/older`,
      `${ORIGIN}/undated`,
    ]);
    // Identity is the row, not the link: a slug edit must not read as a new
    // story in every reader app.
    expect(items.map((entry) => entry.id)).toEqual([
      'post:1',
      'newsletter:february',
      'post:2',
      'post:3',
    ]);
    expect(items[1]?.summary).toBe('The bulletin summary.');
    expect(items[2]?.publishedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(items[3]?.publishedAt).toBeNull();
  });

  it('sorts two rows with the same timestamp by URL, in both directions', () => {
    const dated = '2026-01-01T00:00:00.000Z';
    const items = buildNewsFeedItems({
      siteUrl: ORIGIN,
      posts: [
        post({ id: 1, title: 'B', slug: 'b', published_at: dated }),
        post({ id: 2, title: 'A', slug: 'a', published_at: dated }),
      ],
      newsletters: [],
    });
    expect(items.map((entry) => entry.url)).toEqual([`${ORIGIN}/a`, `${ORIGIN}/b`]);

    const undated = buildNewsFeedItems({
      siteUrl: ORIGIN,
      posts: [],
      newsletters: [
        newsletter({ title: 'Zulu', slug: 'zulu', published_at: null }),
        newsletter({ title: 'Alpha', slug: 'alpha', published_at: null }),
      ],
    });
    expect(undated.map((entry) => entry.url)).toEqual([
      `${ORIGIN}/newsletters/alpha`,
      `${ORIGIN}/newsletters/zulu`,
    ]);
  });

  it('falls back to an empty summary for a bulletin with no description', () => {
    const items = buildNewsFeedItems({
      siteUrl: ORIGIN,
      posts: [],
      newsletters: [newsletter({ description: null })],
    });

    expect(items).toHaveLength(1);
    expect(items[0]?.summary).toBe('');
  });

  it('keeps insertion order when two rows share a URL', () => {
    // Duplicate slugs are not reachable through either editor, but the
    // comparator must still answer 0 rather than claim one URL is greater.
    const items = buildNewsFeedItems({
      siteUrl: ORIGIN,
      posts: [
        post({ id: 1, title: 'One', slug: 'same' }),
        post({ id: 2, title: 'Two', slug: 'same' }),
      ],
      newsletters: [],
    });

    expect(items.map((entry) => entry.id)).toEqual(['post:1', 'post:2']);
  });

  it('drops a row with no readable title or no slug', () => {
    const items = buildNewsFeedItems({
      siteUrl: ORIGIN,
      posts: [
        post({ title: '   ' }),
        post({ id: 2, title: 'No slug', slug: '  ' }),
        post({ id: 3, title: 'Valid', slug: 'valid' }),
      ],
      newsletters: [newsletter({ title: '', slug: 'empty-title' })],
    });
    expect(items.map((entry) => entry.title)).toEqual(['Valid']);
  });

  it('caps the feed at the newest items', () => {
    const posts = Array.from({ length: NEWS_FEED_LIMIT + 10 }, (_, index) =>
      post({
        id: index,
        title: `Post ${index}`,
        slug: `post-${index}`,
        published_at: new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString(),
      })
    );

    const items = buildNewsFeedItems({ siteUrl: ORIGIN, posts, newsletters: [] });

    expect(items).toHaveLength(NEWS_FEED_LIMIT);
    expect(items[0]?.title).toBe(`Post ${NEWS_FEED_LIMIT + 9}`);
    expect(items.at(-1)?.title).toBe('Post 10');
  });
});

describe('buildNewsFeedMeta', () => {
  it('builds the RSS self URL and the archive URL from one origin', () => {
    const meta = buildNewsFeedMeta({
      siteName: 'Example Chapter',
      siteUrl: `${ORIGIN}/`,
      format: 'rss',
    });

    expect(meta).toMatchObject({
      title: 'Example Chapter: news and bulletins',
      homeUrl: `${ORIGIN}/news`,
      feedUrl: `${ORIGIN}/news/feed.xml`,
    });
    // The description follows the configured site name; it is not a second
    // copy of the chapter name that a rename would leave behind.
    expect(meta.description).toContain('Example Chapter');
  });

  it('advertises the JSON document when that is the format', () => {
    const meta = buildNewsFeedMeta({
      siteName: 'Example Chapter',
      siteUrl: ORIGIN,
      format: 'json',
    });
    expect(meta.feedUrl).toBe(`${ORIGIN}/news/feed.json`);
  });
});

describe('escapeXml', () => {
  it('escapes markup and apostrophes', () => {
    expect(escapeXml(`Fish & chips <b>"quoted"</b> it's`)).toBe(
      'Fish &amp; chips &lt;b&gt;&quot;quoted&quot;&lt;/b&gt; it&apos;s'
    );
  });

  it('removes control characters XML 1.0 forbids', () => {
    // A vertical tab or NUL in a pasted title would invalidate the whole
    // document for every reader, so it is removed rather than encoded.
    expect(escapeXml('a\u0000b\u000bc\u001fd')).toBe('abcd');
    expect(escapeXml('line\nbreak\ttab')).toBe('line\nbreak\ttab');
  });
});

describe('buildRssFeed', () => {
  const meta = buildNewsFeedMeta({
    siteName: 'Example Chapter',
    siteUrl: ORIGIN,
    format: 'rss',
  });

  it('writes channel metadata, a self link, and one item per entry', () => {
    const xml = buildRssFeed(
      [
        item({
          title: 'Fish & chips <night>',
          summary: `It's "on"`,
          publishedAt: '2026-03-03T00:00:00.000Z',
        }),
      ],
      meta
    );

    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain('<title>Example Chapter: news and bulletins</title>');
    expect(xml).toContain(`<link>${ORIGIN}/news</link>`);
    expect(xml).toContain(
      `<atom:link href="${ORIGIN}/news/feed.xml" rel="self" type="application/rss+xml" />`
    );
    expect(xml).toContain('<lastBuildDate>Tue, 03 Mar 2026 00:00:00 GMT</lastBuildDate>');
    expect(xml).toContain('<title>Fish &amp; chips &lt;night&gt;</title>');
    expect(xml).toContain('<description>It&apos;s &quot;on&quot;</description>');
    expect(xml).toContain('<guid isPermaLink="false">post:1</guid>');
    expect(xml).toContain('<pubDate>Tue, 03 Mar 2026 00:00:00 GMT</pubDate>');
    expect(xml.match(/<item>/g)).toHaveLength(1);
  });

  it('omits dates it cannot read instead of emitting an invalid document', () => {
    const xml = buildRssFeed([item({ publishedAt: 'not-a-date', summary: '' })], meta);

    expect(xml).not.toContain('<pubDate>');
    expect(xml).not.toContain('<lastBuildDate>');
    expect(xml).not.toContain('<description></description>');
    expect(xml).toContain('<guid isPermaLink="false">post:1</guid>');
  });

  it('writes a valid, itemless channel when nothing is published', () => {
    const xml = buildRssFeed([], meta);

    expect(xml).toContain('<channel>');
    expect(xml).not.toContain('<item>');
    expect(xml).not.toContain('<lastBuildDate>');
    expect(xml.endsWith('</rss>\n')).toBe(true);
  });
});

describe('buildJsonFeed', () => {
  const meta = buildNewsFeedMeta({
    siteName: 'Example Chapter',
    siteUrl: ORIGIN,
    format: 'json',
  });

  it('writes JSON Feed 1.1 items with a summary and a date', () => {
    const parsed = JSON.parse(
      buildJsonFeed([item({ summary: 'A short summary.' })], meta)
    ) as Record<string, unknown>;

    expect(parsed).toMatchObject({
      version: 'https://jsonfeed.org/version/1.1',
      title: 'Example Chapter: news and bulletins',
      home_page_url: `${ORIGIN}/news`,
      feed_url: `${ORIGIN}/news/feed.json`,
      language: 'en-US',
    });
    expect(parsed.items).toEqual([
      {
        id: 'post:1',
        url: `${ORIGIN}/a-post`,
        title: 'A post',
        summary: 'A short summary.',
        content_text: 'A short summary.',
        date_published: '2026-03-01T00:00:00.000Z',
      },
    ]);
  });

  it('keeps content_text required when a row has no summary or date', () => {
    const parsed = JSON.parse(buildJsonFeed([item({ summary: '', publishedAt: null })], meta)) as {
      items: Record<string, unknown>[];
    };

    expect(parsed.items[0]).toEqual({
      id: 'post:1',
      url: `${ORIGIN}/a-post`,
      title: 'A post',
      content_text: 'A post',
    });
  });
});
