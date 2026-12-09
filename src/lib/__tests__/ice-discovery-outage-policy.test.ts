// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IceCrawlStore } from '@/lib/ice-crawl-store';

const mocks = vi.hoisted(() => ({
  listPending: vi.fn(),
  ensureSource: vi.fn(),
  reportByUrl: vi.fn(),
  recordAttempt: vi.fn(),
  rotate: vi.fn(),
  review: vi.fn(),
  countPending: vi.fn(),
  fetchPage: vi.fn(),
  refine: vi.fn(),
}));

vi.mock('@/lib/env', () => ({ env: { ICE_DISCOVERY_AUTO_PUBLISH: undefined } }));
vi.mock('@/lib/ice-crawl', () => ({
  validatePublicUrl: (url: string) => url,
  fetchCrawlDocument: mocks.fetchPage,
}));
vi.mock('@/lib/ice-crawl-images', () => ({
  extractEvidenceImageUrls: () => [],
  ingestIcePageImageUrls: async () => 0,
}));
vi.mock('@/lib/ice-crawl-store', () => ({
  countPendingIceCrawlDiscoveries: mocks.countPending,
  getDiscoveryReportForPromotion: vi.fn(),
  getOrCreateDiscoverySource: mocks.ensureSource,
  getSourceReportByUrl: mocks.reportByUrl,
  insertIceSourceReports: vi.fn(),
  listPendingIceCrawlDiscoveries: mocks.listPending,
  promoteDiscoveryReport: vi.fn(),
  recordIceCrawlDiscoveryAttempt: mocks.recordAttempt,
  requeueExhaustedIceCrawlDiscoveries: vi.fn(async () => ({ requeued: 0, skipped: 0 })),
  reviewIceCrawlDiscovery: mocks.review,
  rotateIceCrawlDiscovery: mocks.rotate,
  upsertIceCrawlPage: vi.fn(),
}));
vi.mock('@/lib/ice-source-refine', () => ({
  InvalidSourceDigestError: class InvalidSourceDigestError extends Error {},
  refineSourceTextWithAiOutcome: mocks.refine,
}));

import { processPendingDiscoveries } from '@/lib/ice-crawl-intake';

/**
 * Both directions of the retry policy, through the real intake.
 *
 * The bug this covers: the intake recorded an attempt for *any* missing
 * refinement, so a provider outage — the screen never answering — spent the
 * candidate's budget. Six runs of an outage later the row was at the ceiling and
 * stranded. A genuine per-candidate failure must still consume budget and end
 * visibly; an outage must not consume any.
 */
const store = {} as IceCrawlStore;
const discovery = {
  id: 'row-1',
  url: 'https://example.test/story',
  title: 'ICE agents arrest 12 in Fair Oaks',
};
const page = {
  finalUrl: 'https://example.test/story',
  text: `<html><head><title>ICE agents arrest 12 in Fair Oaks</title></head><body>${'Federal ICE agents arrested twelve people during an enforcement operation in Fair Oaks. '.repeat(4)}</body></html>`,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.listPending.mockResolvedValue([discovery]);
  mocks.ensureSource.mockResolvedValue({ id: 'source-1' });
  mocks.reportByUrl.mockResolvedValue(null);
  mocks.countPending.mockResolvedValue(0);
  mocks.fetchPage.mockResolvedValue(page);
  mocks.review.mockResolvedValue(null);
});

describe('discovery intake retry policy', () => {
  it('does not spend a candidate budget when the provider is down', async () => {
    mocks.refine.mockResolvedValue({ kind: 'no-answer', status: 429 });

    const summary = await processPendingDiscoveries(store, { limit: 1 });

    expect(mocks.recordAttempt).not.toHaveBeenCalled();
    expect(mocks.rotate).toHaveBeenCalledTimes(1);
    expect(mocks.rotate.mock.calls[0][1]).toBe('row-1');
    expect(mocks.rotate.mock.calls[0][2]).toContain('429');
    expect(summary.retried).toBe(1);
    expect(summary.exhausted).toBe(0);
    expect(summary.outcomes[0]?.status).toBe('retry');
  });

  it('does not spend a candidate budget when there was no response at all', async () => {
    mocks.refine.mockResolvedValue({ kind: 'no-answer', status: null });

    const summary = await processPendingDiscoveries(store, { limit: 1 });

    expect(mocks.recordAttempt).not.toHaveBeenCalled();
    expect(mocks.rotate).toHaveBeenCalledTimes(1);
    expect(summary.retried).toBe(1);
  });

  it('charges a genuine candidate failure until it terminates visibly', async () => {
    mocks.fetchPage.mockRejectedValue(new Error('Source returned HTTP 503'));
    mocks.recordAttempt.mockResolvedValue({ outcome: 'exhausted', attemptCount: 6 });

    const summary = await processPendingDiscoveries(store, { limit: 1 });

    expect(mocks.recordAttempt).toHaveBeenCalledTimes(1);
    expect(mocks.recordAttempt.mock.calls[0][1]).toBe('row-1');
    expect(mocks.rotate).not.toHaveBeenCalled();
    expect(summary.exhausted).toBe(1);
    expect(summary.outcomes[0]?.status).toBe('exhausted');
  });

  it('charges an unusable answer from an available provider', async () => {
    // The provider answered; the answer did not fit the page. That is bounded by
    // the same ceiling as any other candidate failure, unlike an outage.
    mocks.refine.mockResolvedValue({ kind: 'unusable-answer' });
    mocks.recordAttempt.mockResolvedValue({ outcome: 'retry', attemptCount: 2 });

    const summary = await processPendingDiscoveries(store, { limit: 1 });

    expect(mocks.recordAttempt).toHaveBeenCalledTimes(1);
    expect(mocks.rotate).not.toHaveBeenCalled();
    expect(summary.retried).toBe(1);
  });

  it('rejects a page the screen refused (HTTP 400) on the record', async () => {
    mocks.refine.mockResolvedValue({ kind: 'no-answer', status: 400 });

    const summary = await processPendingDiscoveries(store, { limit: 1 });

    expect(mocks.recordAttempt).not.toHaveBeenCalled();
    expect(mocks.rotate).not.toHaveBeenCalled();
    expect(mocks.review).toHaveBeenCalledTimes(1);
    expect(mocks.review.mock.calls[0][2]).toMatchObject({ status: 'rejected' });
    expect(summary.rejected).toBe(1);
  });
});
