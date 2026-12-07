// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The aggregate source-report reads use `getIceCrawlStore()`, which is built
 * with the service-role key. That bypasses the anon RLS policy:
 *
 *   using (publication_status = 'published' and rights_status = 'confirmed'
 *          and published_at <= now())
 *
 * so every public query has to apply all three predicates itself. These tests
 * fail if a draft, an unconfirmed summary, or a scheduled (future-dated) report
 * leaks through the archive, a count, a city summary, or the Near-me list.
 */
const placesStore = vi.hoisted(() => ({ current: null as unknown }));

vi.mock('@/lib/ice-crawl-store', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/ice-crawl-store')>();
  return { ...actual, getIceCrawlStore: () => placesStore.current };
});
vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

import {
  getPublishedSourceReportCount,
  getPublishedSourceReports,
  type IceCrawlStore,
  type IceSourceReportInput,
  insertIceSourceReports,
  publishSourceReport,
} from '@/lib/ice-crawl-store';
import { getSourceReportPlaces } from '@/lib/queries/ice-source-report-places';
import { createMockAdminClient } from './supabase-mock';

const PAST = '2020-01-01T00:00:00.000Z';
const FUTURE = '2999-01-01T00:00:00.000Z';

function report(overrides: Record<string, unknown>) {
  return {
    source_name: 'Example News',
    source_url: 'https://example.com/ice',
    source_title: null,
    source_published_at: null,
    source_retrieved_at: PAST,
    title: 'ICE enforcement report',
    text_content: 'A source-attributed report about ICE enforcement activity.',
    city: 'Sacramento',
    state_code: 'CA',
    kind: 'enforcement',
    extraction_method: 'feed',
    dedupe_key: 'report',
    published_at: PAST,
    publication_status: 'published',
    provenance: 'crawl',
    rights_status: 'confirmed',
    refined_text: null,
    refined_at: null,
    ...overrides,
  };
}

const rows = [
  report({ id: 'past-sacramento', city: 'Sacramento', state_code: 'CA' }),
  report({ id: 'past-portland', city: 'Portland', state_code: 'OR', dedupe_key: 'portland' }),
  report({
    id: 'future-fresno',
    city: 'Fresno',
    state_code: 'CA',
    published_at: FUTURE,
    dedupe_key: 'fresno',
  }),
  report({
    id: 'unconfirmed-discovery',
    city: 'Oakland',
    state_code: 'CA',
    dedupe_key: 'unconfirmed',
    provenance: 'discovery',
    rights_status: 'unconfirmed',
    summary: 'An attributed summary that still needs a human rights confirmation.',
  }),
  report({
    id: 'rights-confirmed-draft',
    city: 'San Jose',
    state_code: 'CA',
    dedupe_key: 'held-draft',
    publication_status: 'draft',
  }),
  report({
    id: 'federal-source-row',
    city: 'Washington',
    state_code: 'DC',
    dedupe_key: 'federal-source',
    source_url: 'https://www.ice.gov/news/releases/example',
  }),
  report({
    id: 'federal-draft',
    city: 'Washington',
    state_code: 'DC',
    dedupe_key: 'federal-draft',
    source_url: 'https://ice.gov/news/releases/example',
    publication_status: 'draft',
  }),
];

function makeStore() {
  return createMockAdminClient({
    ice_source_reports: { rows: structuredClone(rows) },
  }) as unknown as IceCrawlStore;
}

beforeEach(() => {
  placesStore.current = makeStore();
});

describe('public source-report reads honour published_at and rights_status', () => {
  it('excludes a future-dated report from the archive', async () => {
    const reports = await getPublishedSourceReports(makeStore(), 50);
    expect(reports.map((row) => row.id)).toEqual(['past-portland', 'past-sacramento']);
  });

  it('excludes an unconfirmed discovery summary from the archive', async () => {
    const reports = await getPublishedSourceReports(makeStore(), 50);
    expect(reports.map((row) => row.id)).not.toContain('unconfirmed-discovery');
  });

  it('excludes a rights-confirmed draft from the archive', async () => {
    const reports = await getPublishedSourceReports(makeStore(), 50);
    expect(reports.map((row) => row.id)).not.toContain('rights-confirmed-draft');
  });

  it('excludes a federal source URL from public reads before the migration', async () => {
    const reports = await getPublishedSourceReports(makeStore(), 50);
    expect(reports.map((row) => row.id)).not.toContain('federal-source-row');
    expect(await getPublishedSourceReportCount(makeStore())).toBe(2);
    expect((await getSourceReportPlaces()).map((place) => place.city)).not.toContain('Washington');
    expect(
      await getPublishedSourceReportCount(makeStore(), {
        query: '',
        kind: 'all',
        stateCode: 'DC',
        city: 'Washington',
      })
    ).toBe(0);
    expect(await publishSourceReport(makeStore(), 'federal-draft')).toBe(false);
  });

  it('excludes federal provenance held only by the page or source relation', async () => {
    const store = createMockAdminClient({
      ice_source_reports: {
        rows: [
          report({
            id: 'federal-page-row',
            city: 'Washington',
            state_code: 'DC',
            dedupe_key: 'federal-page-row',
            source_url: 'https://example.com/story/federal-page',
            page_id: 'federal-page',
            source_id: 'community-source',
          }),
          report({
            id: 'federal-final-url-row',
            city: 'Arlington',
            state_code: 'VA',
            dedupe_key: 'federal-final-url-row',
            source_url: 'https://example.com/story/federal-final-url',
            page_id: 'federal-final-page',
            source_id: 'community-source',
          }),
          report({
            id: 'federal-source-relation-row',
            city: 'Baltimore',
            state_code: 'MD',
            dedupe_key: 'federal-source-relation-row',
            source_url: 'https://example.com/story/federal-source',
            page_id: null,
            source_id: 'federal-source',
          }),
          report({
            id: 'community-provenance-row',
            city: 'Sacramento',
            state_code: 'CA',
            dedupe_key: 'community-provenance-row',
            source_url: 'https://example.com/story/community',
            page_id: 'community-page',
            source_id: 'community-source',
          }),
        ],
      },
      ice_crawl_pages: {
        rows: [
          { id: 'federal-page', url: 'https://www.ice.gov/news/a', final_url: null },
          {
            id: 'federal-final-page',
            url: 'https://example.com/redirect',
            final_url: 'https://www.dhs.gov/news/b',
          },
          {
            id: 'community-page',
            url: 'https://example.com/community',
            final_url: null,
          },
        ],
      },
      ice_crawl_sources: {
        rows: [
          { id: 'federal-source', url: 'https://www.cbp.gov/news' },
          { id: 'community-source', url: 'https://example.com' },
        ],
      },
    }) as unknown as IceCrawlStore;

    expect((await getPublishedSourceReports(store, 50)).map((row) => row.id)).toEqual([
      'community-provenance-row',
    ]);
    expect(await getPublishedSourceReportCount(store)).toBe(1);
    expect(
      await getPublishedSourceReportCount(store, {
        query: '',
        kind: 'all',
        stateCode: 'DC',
        city: 'Washington',
      })
    ).toBe(0);
    expect(
      await getPublishedSourceReportCount(store, {
        query: '',
        kind: 'all',
        stateCode: 'CA',
        city: 'Sacramento',
      })
    ).toBe(1);

    placesStore.current = store;
    expect(await getSourceReportPlaces()).toEqual([
      { city: 'Sacramento', stateCode: 'CA', count: 1 },
    ]);
  });

  it('hydrates a full export chunk without one oversized id filter', async () => {
    const manyRows = Array.from({ length: 1005 }, (_, index) =>
      report({
        id: `bulk-${String(index).padStart(4, '0')}`,
        dedupe_key: `bulk-${index}`,
        title: `Report ${index}`,
      })
    );
    const store = createMockAdminClient({
      ice_source_reports: { rows: manyRows },
    }) as unknown as IceCrawlStore;

    const reports = await getPublishedSourceReports(store, 1000);
    expect(reports).toHaveLength(1000);
    expect(await getPublishedSourceReportCount(store)).toBe(1005);
    expect((await getPublishedSourceReports(store, 1000, 1000)).map((row) => row.id)).toHaveLength(
      5
    );
  });

  it('retains independent URLs that mention a federal host in the path or query', async () => {
    const store = createMockAdminClient({
      ice_source_reports: {
        rows: [
          report({
            id: 'path-mention',
            dedupe_key: 'path-mention',
            source_url: 'https://example.com/story/foo.ice.gov/bar',
          }),
          report({
            id: 'query-mention',
            dedupe_key: 'query-mention',
            source_url: 'https://example.com/?next=https://www.ice.gov/x',
          }),
        ],
      },
    }) as unknown as IceCrawlStore;

    const reports = await getPublishedSourceReports(store, 50);
    expect(reports.map((row) => row.id)).toEqual(['path-mention', 'query-mention']);
    expect(await getPublishedSourceReportCount(store)).toBe(2);
  });

  it('refuses a federal report write before the migration trigger exists', async () => {
    const row = {
      source_id: 'source-1',
      page_id: null,
      source_name: 'ICE',
      source_url: 'https://www.ice.gov/news/releases/example',
      source_title: null,
      source_published_at: null,
      source_retrieved_at: PAST,
      title: 'ICE enforcement report',
      text_content: 'A federal release.',
      city: null,
      state_code: null,
      kind: 'enforcement',
      extraction_method: 'feed',
      dedupe_key: 'federal-write',
    } satisfies IceSourceReportInput;

    await expect(insertIceSourceReports(makeStore(), [row])).rejects.toThrow(
      'Federal newsroom sources are excluded.'
    );
  });

  it('excludes a future-dated, unconfirmed, or draft report from exact counts', async () => {
    expect(await getPublishedSourceReportCount(makeStore())).toBe(2);
  });

  it('excludes a future-dated city from city-filtered public reads', async () => {
    const futureFilters = { query: '', kind: 'all' as const, stateCode: 'CA', city: 'Fresno' };
    expect(await getPublishedSourceReportCount(makeStore(), futureFilters)).toBe(0);
    expect(await getPublishedSourceReports(makeStore(), 12, 0, futureFilters)).toEqual([]);

    const publishedFilters = {
      query: '',
      kind: 'all' as const,
      stateCode: 'CA',
      city: 'Sacramento',
    };
    expect(await getPublishedSourceReportCount(makeStore(), publishedFilters)).toBe(1);
    expect(
      (await getPublishedSourceReports(makeStore(), 12, 0, publishedFilters)).map((row) => row.id)
    ).toEqual(['past-sacramento']);
  });

  it('excludes a future-dated city from the Near-me place list', async () => {
    const places = await getSourceReportPlaces();
    expect(places).toEqual([
      { city: 'Sacramento', stateCode: 'CA', count: 1 },
      { city: 'Portland', stateCode: 'OR', count: 1 },
    ]);
  });

  it('excludes a rights-confirmed draft from the Near-me place list', async () => {
    const places = await getSourceReportPlaces();
    expect(places.map((place) => place.city)).not.toContain('San Jose');
  });
});
