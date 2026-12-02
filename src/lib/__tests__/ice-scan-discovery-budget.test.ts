// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  discoverNewsFeeds,
  NEWS_FEEDS,
  orderFeedsByStaleness,
} from '../../../supabase/functions/_shared/ice-scan-discovery';

describe('ice scan feed budget', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('performs no feed request when the discovery deadline has no start window left', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const result = await discoverNewsFeeds({}, Date.now() + 1_000);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.candidates).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings.every((warning) => warning.includes('discovery deadline'))).toBe(true);
  });

  it('refuses to start a feed with less than its full request window', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const result = await discoverNewsFeeds({}, Date.now() + 13_000);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.candidates).toEqual([]);
    expect(result.warnings.length).toBeGreaterThan(0);
  });

  it('orders feeds by least-recent success so a skipped tail is not starved', () => {
    const newest = NEWS_FEEDS[0];
    const oldest = NEWS_FEEDS[1];
    const health = Object.fromEntries(
      NEWS_FEEDS.map((feed) => [
        `rss:${feed.id}`,
        {
          failures: 0,
          next_attempt_at: null,
          last_error: null,
          last_success_at:
            feed.id === oldest.id
              ? '2025-01-01T00:00:00.000Z'
              : feed.id === newest.id
                ? '2026-12-01T00:00:00.000Z'
                : '2026-06-01T00:00:00.000Z',
        },
      ])
    );

    const ordered = orderFeedsByStaleness(health);

    expect(ordered[0]?.id).toBe(oldest.id);
    expect(ordered.at(-1)?.id).toBe(newest.id);
  });
});
