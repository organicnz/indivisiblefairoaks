import { newsFeedResponse } from '@/lib/news-feed-response';

/**
 * `GET /news/feed.json` — the same feed as JSON Feed 1.1.
 *
 * Both documents come from `newsFeedResponse`, so a format is a parameter and
 * an item cannot appear in one and be missing from the other.
 */
export function GET() {
  return newsFeedResponse('json');
}
