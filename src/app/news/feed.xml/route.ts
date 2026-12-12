import { newsFeedResponse } from '@/lib/news-feed-response';

/**
 * `GET /news/feed.xml` — the chapter's RSS 2.0 feed.
 *
 * The cached post and bulletin reads, the one item list and the headers live in
 * `newsFeedResponse`, shared with the JSON document so the two cannot drift.
 */
export function GET() {
  return newsFeedResponse('rss');
}
