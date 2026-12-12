// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const connection = vi.hoisted(() => vi.fn(async () => {}));
const getPublishedPosts = vi.hoisted(() => vi.fn());
const getNewsletters = vi.hoisted(() => vi.fn());

vi.mock('next/server', () => ({ connection }));
vi.mock('@/config/site', () => ({
  SITE_NAME: 'Example Chapter',
  SITE_URL: 'https://example.org',
}));
vi.mock('@/lib/queries/content', () => ({ getPublishedPosts }));
vi.mock('@/lib/queries/civic', () => ({ getNewsletters }));

const { GET: getRss } = await import('@/app/news/feed.xml/route');
const { GET: getJson } = await import('@/app/news/feed.json/route');

describe('the news feed routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getPublishedPosts.mockResolvedValue([
      {
        id: 7,
        title: 'Fish & chips <night>',
        slug: 'fish-and-chips',
        excerpt: 'A & B',
        published_at: '2026-03-01T00:00:00.000Z',
        created_at: '2026-02-01T00:00:00.000Z',
      },
    ]);
    getNewsletters.mockResolvedValue([
      {
        title: 'April bulletin',
        slug: 'april',
        description: 'Issue one.',
        published_at: '2026-04-01T00:00:00.000Z',
      },
    ]);
  });

  it('serves RSS from the shared cached reads, with an escaped title', async () => {
    const response = await getRss();

    expect(connection).toHaveBeenCalledOnce();
    expect(getPublishedPosts).toHaveBeenCalledOnce();
    expect(getNewsletters).toHaveBeenCalledOnce();
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/rss+xml; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toContain('s-maxage=3600');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');

    const body = await response.text();
    expect(body).toContain('<link>https://example.org/news</link>');
    expect(body).toContain(
      '<atom:link href="https://example.org/news/feed.xml" rel="self" type="application/rss+xml" />'
    );
    expect(body).toContain('<title>Fish &amp; chips &lt;night&gt;</title>');
    expect(body).toContain('<guid isPermaLink="false">post:7</guid>');
    expect(body).toContain('<guid isPermaLink="false">newsletter:april</guid>');
  });

  it('serves the same items as JSON Feed 1.1', async () => {
    const response = await getJson();

    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('application/feed+json; charset=utf-8');

    const feed = (await response.json()) as {
      version: string;
      feed_url: string;
      items: Array<{ id: string; url: string }>;
    };
    expect(feed.version).toBe('https://jsonfeed.org/version/1.1');
    expect(feed.feed_url).toBe('https://example.org/news/feed.json');
    // The bulletin is newer, so it leads both documents.
    expect(feed.items.map((entry) => entry.id)).toEqual(['newsletter:april', 'post:7']);
    expect(feed.items[1]?.url).toBe('https://example.org/fish-and-chips');
  });
});
