// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DISCOVERY_SOURCE_LABEL, DISCOVERY_SOURCE_URL } from '@/lib/ice-crawl-constants';
import {
  evaluateIceInvariant,
  type IceInvariantInput,
  PRESERVED_DISCOVERY_DRAFT_FLOOR,
  PRESERVED_INDEPENDENT_OUTLETS,
  PRESERVED_PUBLISHED_REPORT_FLOOR,
} from '@/lib/ice-invariant';
import { run } from '../../../scripts/bun-exec.mjs';

const COMMUNITY_SOURCE = '11111111-1111-4111-8111-111111111111';
const SENTINEL_SOURCE = '22222222-2222-4222-8222-222222222222';
const FEDERAL_SOURCE = '33333333-3333-4333-8333-333333333333';
const COMMUNITY_PAGE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const FEDERAL_PAGE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function fixture(): IceInvariantInput {
  const published = Array.from({ length: PRESERVED_PUBLISHED_REPORT_FLOOR }, (_, index) => ({
    id: `published-${index}`,
    source_id: COMMUNITY_SOURCE,
    page_id: COMMUNITY_PAGE,
    source_url: 'https://stopice.net/?data=1',
    publication_status: 'published',
    provenance: 'community',
    source_name: 'Stop ICE Alerts Network',
  }));
  const drafts = Array.from({ length: PRESERVED_DISCOVERY_DRAFT_FLOOR }, (_, index) => ({
    id: `draft-${index}`,
    source_id: SENTINEL_SOURCE,
    page_id: null,
    source_url: `https://independent.example/story-${index}`,
    publication_status: 'draft',
    provenance: 'discovery',
    source_name: index < 8 ? 'Fox News' : index < 15 ? 'Newsweek' : 'Independent',
  }));

  return {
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
    reports: [...published, ...drafts],
    discoveries: [],
  };
}

describe('federal-lane invariant', () => {
  it('passes a clean payload, empty cache lane, preserved drafts, sentinel, and outlets', () => {
    const result = evaluateIceInvariant(fixture());

    expect(result.ok).toBe(true);
    expect(result.failures).toEqual([]);
    expect(result.summary.cacheOfficialItems).toBe(0);
    expect(result.summary.enabledFederalSources).toBe(0);
    expect(result.summary.publishedReports).toBe(PRESERVED_PUBLISHED_REPORT_FLOOR);
    expect(result.summary.discoveryDrafts).toBe(PRESERVED_DISCOVERY_DRAFT_FLOOR);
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

  it('fails when the persisted cache carries official items', () => {
    const input = fixture();
    const result = evaluateIceInvariant({
      ...input,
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

  it('fails nested official items even when the top-level count is zero', () => {
    const input = fixture();
    const result = evaluateIceInvariant({
      ...input,
      cacheRows: [
        {
          id: 'current',
          payload: { official: { status: 'ok', itemCount: 0, items: [{ id: 'nested' }] } },
        },
      ],
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        'ice_rapid_feed_cache[current]: official.items contains 1 official item(s)',
      ])
    );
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

  it('fails when the preservation floor, sentinel, or independent outlets disappear', () => {
    const input = fixture();
    const result = evaluateIceInvariant({
      ...input,
      sources: input.sources.filter((source) => source.id !== SENTINEL_SOURCE),
      reports: input.reports
        .filter((report) => report.id === 'published-0')
        .concat(
          Array.from({ length: PRESERVED_DISCOVERY_DRAFT_FLOOR - 1 }, (_, index) => ({
            id: `draft-${index}`,
            source_id: SENTINEL_SOURCE,
            page_id: null,
            source_url: `https://independent.example/story-${index}`,
            publication_status: 'draft',
            provenance: 'discovery',
            source_name: null,
          }))
        ),
    });

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        expect.stringContaining(
          `${PRESERVED_DISCOVERY_DRAFT_FLOOR - 1} independent discovery draft`
        ),
        expect.stringContaining(`${DISCOVERY_SOURCE_LABEL} sentinel`),
        'preservation: independent outlet Fox News has 0 report(s), expected at least 8',
        'preservation: independent outlet Newsweek has 0 report(s), expected at least 7',
      ])
    );
  });

  it('fails the checked-in negative fixture for both the public and cached lane', () => {
    const fixturePath = new URL(
      '../../../scripts/fixtures/ice-invariant-official.json',
      import.meta.url
    );
    const parsed = JSON.parse(readFileSync(fixturePath, 'utf8')) as IceInvariantInput;
    const result = evaluateIceInvariant(parsed);

    expect(result.ok).toBe(false);
    expect(result.failures).toEqual(
      expect.arrayContaining([
        expect.stringContaining('public /api/ice-rapid: official lane present'),
        expect.stringContaining('ice_rapid_feed_cache[current]: officialReleases contains'),
      ])
    );
  });

  it('makes the CLI fail closed for the negative fixture', () => {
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
