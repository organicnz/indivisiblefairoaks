// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DISCOVERY_SOURCE_LABEL, DISCOVERY_SOURCE_URL } from '@/lib/ice-crawl-constants';
import {
  evaluateIceInvariant,
  ICE_INVARIANT_BASELINE,
  type IceInvariantInput,
  PRESERVED_INDEPENDENT_OUTLETS,
} from '@/lib/ice-invariant';
import { materializeIceInvariantFixture } from '@/lib/ice-invariant-fixture';
import { run } from '../../../scripts/bun-exec.mjs';

const COMMUNITY_SOURCE = '11111111-1111-4111-8111-111111111111';
const SENTINEL_SOURCE = '22222222-2222-4222-8222-222222222222';
const FEDERAL_SOURCE = '33333333-3333-4333-8333-333333333333';
const COMMUNITY_PAGE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FEDERAL_PAGE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function fixture(): IceInvariantInput {
  return materializeIceInvariantFixture({
    extendsBaseline: true,
    publicPayload: {
      generatedAt: '2026-12-02T10:00:00.000Z',
      community: { status: 'ok' },
      alerts: [{ id: 'alert-1' }],
      publicCases: [],
    },
    cacheRows: [
      {
        id: 'current',
        payload: {
          community: { status: 'ok' },
          alerts: [{ id: 'alert-1' }],
          officialReleases: [],
          official: { status: 'unavailable', itemCount: 0 },
        },
      },
    ],
    sources: [
      {
        id: COMMUNITY_SOURCE,
        url: 'https://stopice.net/?data=1',
        label: 'Stop ICE Alerts Network',
        enabled: true,
      },
      {
        id: SENTINEL_SOURCE,
        url: DISCOVERY_SOURCE_URL,
        label: DISCOVERY_SOURCE_LABEL,
        enabled: false,
      },
    ],
    pages: [
      {
        id: COMMUNITY_PAGE,
        source_id: COMMUNITY_SOURCE,
        url: 'https://stopice.net/?data=1',
        final_url: 'https://stopice.net/?data=1',
      },
    ],
  });
}

function removeReports(input: IceInvariantInput, ids: Iterable<string>): IceInvariantInput {
  const removed = new Set(ids);
  return { ...input, reports: input.reports.filter((report) => !removed.has(report.id)) };
}

describe('federal-lane invariant', () => {
  it('records a non-empty, unique identity baseline', () => {
    const baseline = ICE_INVARIANT_BASELINE;
    expect(baseline._counts).toBeDefined();
    expect(baseline.publishedCommunityReportIds.length).toBeGreaterThanOrEqual(4_373);
    expect(baseline.discoveryDraftIds.length).toBeGreaterThanOrEqual(205);
    expect(new Set(baseline.publishedCommunityReportIds).size).toBe(
      baseline.publishedCommunityReportIds.length
    );
    expect(new Set(baseline.discoveryDraftIds).size).toBe(baseline.discoveryDraftIds.length);
    expect(baseline.outletReportIds['Fox News'].length).toBeGreaterThanOrEqual(8);
    expect(baseline.outletReportIds.Newsweek.length).toBeGreaterThanOrEqual(7);
    expect(baseline.publishedCommunityReportIds).toHaveLength(
      baseline._counts?.publishedCommunityReports as number
    );
    expect(baseline.discoveryDraftIds).toHaveLength(
      baseline._counts?.independentDiscoveryDrafts as number
    );
    for (const outlet of PRESERVED_INDEPENDENT_OUTLETS) {
      expect(baseline.outletReportIds[outlet]).toHaveLength(
        baseline._counts?.outletReports[outlet] as number
      );
    }
  });

  it('passes a clean payload, empty cache lane, baseline identities, sentinel, and outlets', () => {
    const result = evaluateIceInvariant(fixture());

    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
    expect(result.summary.cacheOfficialItems).toBe(0);
    expect(result.summary.enabledFederalSources).toBe(0);
    expect(result.summary.publishedReports).toBe(
      ICE_INVARIANT_BASELINE.publishedCommunityReportIds.length
    );
    expect(result.summary.discoveryDrafts).toBe(ICE_INVARIANT_BASELINE.discoveryDraftIds.length);
    expect(result.summary.baselineMissing).toEqual({
      publishedCommunityReports: 0,
      discoveryDrafts: 0,
      outlets: { 'Fox News': 0, Newsweek: 0 },
    });
    expect(result.summary.sentinel).toEqual({
      present: true,
      enabled: false,
      label: DISCOVERY_SOURCE_LABEL,
    });
    for (const outlet of PRESERVED_INDEPENDENT_OUTLETS) {
      expect(result.summary.preservedOutlets[outlet]).toBe(true);
    }
  });

  it('fails when the public payload carries an official lane, even when empty', () => {
    const input = fixture();
    const result = evaluateIceInvariant({
      ...input,
      publicPayload: {
        ...(input.publicPayload as Record<string, unknown>),
        officialReleases: [],
      },
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining(['public /api/ice-rapid: official lane present at $.officialReleases'])
    );
  });

  it('fails when the persisted cache carries top-level official items', () => {
    const result = evaluateIceInvariant({
      ...fixture(),
      cacheRows: [
        {
          id: 'current',
          payload: {
            officialReleases: [{ id: 'official-1' }],
            official: { status: 'ok', itemCount: 18 },
          },
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        'ice_rapid_feed_cache[current]: officialReleases contains 1 official item(s)',
        'ice_rapid_feed_cache[current]: official.itemCount is 18, expected 0',
      ])
    );
  });

  it('fails nested release-shaped official items when the top-level count is zero', () => {
    const result = evaluateIceInvariant({
      ...fixture(),
      cacheRows: [
        {
          id: 'current',
          payload: {
            official: {
              status: 'ok',
              itemCount: 0,
              items: [{ id: 'nested', title: 'A real release shape' }],
            },
          },
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        'ice_rapid_feed_cache[current]: official contains 1 official item(s) at official.items[0]',
      ])
    );
  });

  it('finds release-shaped items nested through arrays and group objects', () => {
    const result = evaluateIceInvariant({
      ...fixture(),
      cacheRows: [
        {
          id: 'current',
          payload: {
            official: {
              status: 'ok',
              itemCount: 0,
              groups: [[{ id: 'deep' }], { items: [{ publishedAt: '2026-12-01' }] }],
            },
          },
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        'ice_rapid_feed_cache[current]: official contains 2 official item(s) at official.groups[0][0], official.groups[1].items[0]',
      ])
    );
  });

  it('ignores an official errors array with no release-shaped items', () => {
    const result = evaluateIceInvariant({
      ...fixture(),
      cacheRows: [
        {
          id: 'current',
          payload: {
            official: {
              status: 'unavailable',
              itemCount: 0,
              errors: ['fetch failed', { message: 'upstream timeout' }, { title: 'fetch failed' }],
            },
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.summary.cacheOfficialItems).toBe(0);
  });

  it('does not mistake the cleared root source metadata for an official item', () => {
    const result = evaluateIceInvariant({
      ...fixture(),
      cacheRows: [
        {
          id: 'current',
          payload: {
            official: {
              status: 'unavailable',
              sourceName: 'Federal newsroom feed',
              sourceUrl: 'https://www.ice.gov/newsroom',
              itemCount: 0,
            },
          },
        },
      ],
    });

    expect(result.ok).toBe(true);
    expect(result.summary.cacheOfficialItems).toBe(0);
  });

  it('names deleted baseline published reports, discovery drafts, and outlet reports', () => {
    const input = fixture();
    const missingPublished = ICE_INVARIANT_BASELINE.publishedCommunityReportIds[0];
    const missingFox = ICE_INVARIANT_BASELINE.outletReportIds['Fox News'][0];
    const outletIds = new Set(Object.values(ICE_INVARIANT_BASELINE.outletReportIds).flat());
    const missingDraft = ICE_INVARIANT_BASELINE.discoveryDraftIds.find((id) => !outletIds.has(id));
    expect(missingDraft).toBeDefined();

    const result = evaluateIceInvariant(
      removeReports(input, [missingPublished, missingFox, missingDraft as string])
    );

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        expect.stringContaining(missingPublished),
        expect.stringContaining(missingDraft as string),
        expect.stringContaining(`independent outlet Fox News is missing 1 baseline report`),
        expect.stringContaining(missingFox),
      ])
    );
    expect(result.summary.baselineMissing.publishedCommunityReports).toBe(1);
    expect(result.summary.baselineMissing.discoveryDrafts).toBe(2);
    expect(result.summary.baselineMissing.outlets['Fox News']).toBe(1);
  });

  it('caps the missing-id list while reporting the full count', () => {
    const missing = ICE_INVARIANT_BASELINE.publishedCommunityReportIds.slice(0, 10);
    const result = evaluateIceInvariant(removeReports(fixture(), missing));

    const failure = result.failures.find((entry) =>
      entry.includes('baseline published community report(s) missing')
    );
    expect(failure).toContain('10 baseline published community report(s) missing');
    expect(failure).toContain('… (2 more)');
  });

  it('fails on an enabled federal source and federal page/report rows', () => {
    const input = fixture();
    const result = evaluateIceInvariant({
      ...input,
      sources: [
        ...input.sources,
        {
          id: FEDERAL_SOURCE,
          url: 'https://www.ice.gov/newsroom',
          label: 'ICE newsroom',
          enabled: true,
        },
      ],
      pages: [
        ...input.pages,
        {
          id: FEDERAL_PAGE,
          source_id: FEDERAL_SOURCE,
          url: 'https://www.ice.gov/news/releases/example',
          final_url: null,
        },
      ],
      reports: [
        ...input.reports,
        {
          id: 'federal-1',
          source_id: FEDERAL_SOURCE,
          page_id: FEDERAL_PAGE,
          source_url: 'https://www.ice.gov/news/releases/example',
          publication_status: 'published',
          provenance: 'community',
          source_name: 'ICE newsroom',
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        expect.stringContaining('enabled federal source(s)'),
        'ice_crawl_pages: 1 federal page(s) remain',
        'ice_source_reports: 1 federal report(s) remain',
      ])
    );
  });

  it('fails when the disabled discovery sentinel disappears', () => {
    const input = fixture();
    const result = evaluateIceInvariant({
      ...input,
      sources: input.sources.filter((source) => source.id !== SENTINEL_SOURCE),
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([expect.stringContaining(`${DISCOVERY_SOURCE_LABEL} sentinel`)])
    );
  });

  it('makes the CLI fail closed for the nested-official fixture', () => {
    const result = run(
      [
        process.execPath,
        'scripts/check-ice-invariant.mjs',
        '--fixture',
        'scripts/fixtures/ice-invariant-official.json',
      ],
      { cwd: process.cwd() }
    );

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('public /api/ice-rapid: official lane present');
    expect(result.stderr).toContain('official contains 1 official item(s) at official.items[0]');
  });

  it('makes the CLI name deleted baseline identities', () => {
    const result = run(
      [
        process.execPath,
        'scripts/check-ice-invariant.mjs',
        '--fixture',
        'scripts/fixtures/ice-invariant-missing-baseline.json',
      ],
      { cwd: process.cwd() }
    );

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain('00020b37-e353-4afb-9309-d2dcdbb2e0c4');
    expect(result.stderr).toContain('00b77643-b71f-4bd9-943c-419855d4d590');
    expect(result.stderr).toContain('26acf7dd-3b74-48db-81f5-0745e204fef6');
    expect(result.stderr).toContain('baseline published community report(s) missing');
  });

  it('makes the CLI pass an errors-only official cache payload', () => {
    const result = run(
      [
        process.execPath,
        'scripts/check-ice-invariant.mjs',
        '--fixture',
        'scripts/fixtures/ice-invariant-errors-only.json',
      ],
      { cwd: process.cwd() }
    );

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain('ICE federal-lane invariant — PASS');
  });

  it('keeps the host healthcheck aware of the public official lane', () => {
    const unit = readFileSync(
      new URL('../../../deploy/indivisible-web.container', import.meta.url),
      'utf8'
    );

    expect(unit).toContain('/api/ice-rapid');
    expect(unit).toContain('Object.hasOwn(payload, "official")');
    expect(unit).toContain('Object.hasOwn(payload, "officialReleases")');
  });
});
