// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFetchMock } from '@/lib/__tests__/fetch-mock';
import { crawlIceSource, digestTimeoutFor } from '@/lib/ice-crawl';
import type { IceCrawlSource } from '@/lib/ice-crawl-types';

vi.mock('node:dns/promises', () => ({
  lookup: vi.fn(async () => [{ address: '203.0.113.10', family: 4 }]),
}));

const insertReports = vi.hoisted(() => vi.fn(async (_store: unknown, _rows: unknown) => 1));
const refineDigest = vi.hoisted(() => vi.fn());

vi.mock('@/lib/ice-crawl-store', () => ({
  getIceCrawlStore: vi.fn(() => ({})),
  hasIceCrawlPageImage: vi.fn(async () => false),
  insertIceCrawlPageImages: vi.fn(async () => 0),
  insertIceSourceReports: insertReports,
  listIceCrawlFrontier: vi.fn(async () => []),
  saveIceCrawlFrontier: vi.fn(async () => 1),
  updateIceCrawlPageReportCount: vi.fn(async () => {}),
  updateIceCrawlSource: vi.fn(async () => {}),
  upsertIceCrawlPage: vi.fn(async () => ({ id: 'page-1' })),
}));

vi.mock('@/lib/ice-source-refine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ice-source-refine')>();
  return { ...actual, refineSourceReportWithAi: refineDigest };
});

const DIGEST = [
  'Federal immigration agents detained five people in Vista, California, during an operation, officials said.',
  'The agency said the action followed a months-long inquiry. No one was injured, and the source did not identify those detained.',
].join('\n\n');

function feed(itemUrl: string) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"><channel><title>Example feed</title>
<item><title>ICE operation in Vista</title><link>${itemUrl}</link>
<description>ICE agents detained five people during an operation in Vista, California, the agency said.</description>
</item></channel></rss>`;
}

function source(url: string): IceCrawlSource {
  return {
    id: 'source-1',
    url,
    label: 'Example publisher',
    enabled: true,
    max_pages: 4,
    rights_confirmed_at: '2026-12-01T00:00:00.000Z',
    last_crawled_at: null,
    last_status: null,
    last_error: null,
    last_page_count: 0,
    last_report_count: 0,
    relevance_terms: ['ICE'],
    created_at: '2026-12-01T00:00:00.000Z',
    updated_at: '2026-12-01T00:00:00.000Z',
  };
}

function rowsFromLastInsert() {
  const call = insertReports.mock.calls.at(-1);
  return (call?.[1] ?? []) as Array<{ refined_text: string | null }>;
}

beforeEach(() => {
  vi.clearAllMocks();
  refineDigest.mockResolvedValue({ isReport: true, text: DIGEST });
  installFetchMock(
    vi.fn(async (input: string | URL | Request) => {
      const raw =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const url = new URL(raw);
      if (url.pathname === '/robots.txt') {
        return new Response('User-agent: *\nAllow: /\n', {
          status: 200,
          headers: { 'content-type': 'text/plain' },
        });
      }
      if (url.pathname === '/feed.xml') {
        return new Response(feed(`https://${url.hostname}/story`), {
          status: 200,
          headers: { 'content-type': 'application/rss+xml' },
        });
      }
      return new Response('not found', { status: 404 });
    })
  );
});

describe('source report digest admission', () => {
  it('materializes a digest inside the two-source 35s source slice', () => {
    expect(digestTimeoutFor(Date.now() + 17_500)).toBeGreaterThan(5_000);
    expect(digestTimeoutFor(Date.now() + 4_000)).toBeNull();
    expect(digestTimeoutFor()).toBe(20_000);
  });

  it('stores a digest for an unreviewed feed instead of leaving the card body-less', async () => {
    const summary = await crawlIceSource(source('https://example.com/feed.xml'), [], {
      deadline: Date.now() + 17_500,
    });

    expect(summary.reportsFound).toBe(1);
    expect(refineDigest).toHaveBeenCalledTimes(1);
    expect(rowsFromLastInsert()[0]?.refined_text).toBe(DIGEST);
  });

  it('does not spend a digest on an approved short-alert feed', async () => {
    await crawlIceSource(source('https://www.stopice.net/feed.xml'), [], {
      deadline: Date.now() + 17_500,
    });

    expect(refineDigest).not.toHaveBeenCalled();
    expect(rowsFromLastInsert()[0]?.refined_text).toBeNull();
  });

  it('does not start a digest when the source slice has no room for one', async () => {
    await crawlIceSource(source('https://example.com/feed.xml'), [], {
      deadline: Date.now() + 4_000,
    });

    expect(refineDigest).not.toHaveBeenCalled();
    expect(rowsFromLastInsert()[0]?.refined_text).toBeNull();
  });
});
