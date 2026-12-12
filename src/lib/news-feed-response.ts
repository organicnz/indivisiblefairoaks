import { connection } from 'next/server';
import { SITE_NAME, SITE_URL } from '@/config/site';
import { getNewsletters } from '@/lib/queries/civic';
import { getPublishedPosts } from '@/lib/queries/content';
import {
  buildJsonFeed,
  buildNewsFeedItems,
  buildNewsFeedMeta,
  buildRssFeed,
  NEWS_FEED_CACHE_CONTROL,
} from './news-feed';

/**
 * One response builder for both feed documents.
 *
 * The two routes differ only in the format they name, so the query, the item
 * list, the metadata and the cache rule live here once. A third format is a
 * branch in this function, not a third copy of the orchestration.
 *
 * `connection()` makes the route run per request. The data behind it stays
 * cached (`getPublishedPosts` and `getNewsletters` are `'use cache'` reads), so
 * a reader polling the feed costs one cached read, not one database query, and
 * a publish that invalidates the tag is visible on the next fetch.
 */
export async function newsFeedResponse(format: 'rss' | 'json'): Promise<Response> {
  await connection();

  const [posts, newsletters] = await Promise.all([getPublishedPosts(), getNewsletters()]);
  const items = buildNewsFeedItems({ posts, newsletters, siteUrl: SITE_URL });
  const meta = buildNewsFeedMeta({ siteName: SITE_NAME, siteUrl: SITE_URL, format });

  const body = format === 'rss' ? buildRssFeed(items, meta) : buildJsonFeed(items, meta);

  return new Response(body, {
    headers: {
      'Content-Type':
        format === 'rss'
          ? 'application/rss+xml; charset=utf-8'
          : 'application/feed+json; charset=utf-8',
      'Cache-Control': NEWS_FEED_CACHE_CONTROL,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
