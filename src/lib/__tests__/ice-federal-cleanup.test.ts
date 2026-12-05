// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  clearFederalLaneFromRapidPayload,
  FEDERAL_FEED_COPY_KEYS,
  isRetiredFederalCopyKey,
  planFederalIceCleanup,
  RETIRED_OFFICIAL_COPY_PREFIXES,
  rapidPayloadHasFederalLane,
  scrubFederalFeedCopy,
} from '@/lib/ice-federal-cleanup';
import { projectPublicDataPoints } from '../../../supabase/functions/_shared/ice-source-policy';

/** The labels seeded before the lane was retired; prefixes must cover all six. */
const SEEDED_RETIRED_COPY_KEYS = [
  'ice.feed.official.badge',
  'ice.feed.official.link',
  'ice.feed.empty.official.title',
  'ice.feed.empty.official.body',
  'ice.rapid.sources.official.body',
  'ice.rapid.sources.official.link',
] as const;

const ICE_SOURCE = '11111111-1111-4111-8111-111111111111';
const DHS_SOURCE = '22222222-2222-4222-8222-222222222222';
const SENTINEL_SOURCE = '33333333-3333-4333-8333-333333333333';
const COMMUNITY_SOURCE = '44444444-4444-4444-8444-444444444444';
const ICE_PAGE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const COMMUNITY_PAGE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

function fixture() {
  return {
    sources: [
      {
        id: ICE_SOURCE,
        url: 'https://www.ice.gov/newsroom',
        label: 'ICE newsroom',
        enabled: true,
      },
      {
        id: DHS_SOURCE,
        url: 'https://www.dhs.gov/news-releases',
        label: 'DHS newsroom',
        enabled: false,
      },
      {
        id: SENTINEL_SOURCE,
        url: 'https://www.ice.gov/',
        label: 'Nationwide web discovery',
        enabled: false,
      },
      {
        id: COMMUNITY_SOURCE,
        url: 'https://stopice.net/?data=1',
        label: 'Stop ICE Alerts Network',
        enabled: true,
      },
    ],
    pages: [
      {
        id: ICE_PAGE,
        source_id: ICE_SOURCE,
        url: 'https://www.ice.gov/news/releases/example',
        final_url: null,
      },
      {
        id: COMMUNITY_PAGE,
        source_id: COMMUNITY_SOURCE,
        url: 'https://stopice.net/?data=1',
        final_url: 'https://stopice.net/?data=1',
      },
    ],
    reports: [
      {
        id: 'r1',
        source_id: ICE_SOURCE,
        page_id: ICE_PAGE,
        source_url: 'https://www.ice.gov/news/releases/example',
        publication_status: 'published',
      },
      {
        id: 'r2',
        source_id: DHS_SOURCE,
        page_id: null,
        source_url: 'https://www.dhs.gov/news-releases/example',
        publication_status: 'draft',
      },
      {
        id: 'r3',
        source_id: COMMUNITY_SOURCE,
        page_id: ICE_PAGE,
        source_url: 'https://independent.example/story',
        publication_status: 'published',
      },
      {
        id: 'r4',
        source_id: SENTINEL_SOURCE,
        page_id: COMMUNITY_PAGE,
        source_url: 'https://independent.example/discovery-draft',
        publication_status: 'draft',
      },
      {
        id: 'r5',
        source_id: COMMUNITY_SOURCE,
        page_id: COMMUNITY_PAGE,
        source_url: 'https://stopice.net/?data=1',
        publication_status: 'published',
      },
      {
        id: 'r6',
        source_id: COMMUNITY_SOURCE,
        page_id: COMMUNITY_PAGE,
        source_url: 'https://www.cbp.gov/newsroom/example',
        publication_status: 'draft',
      },
    ],
    discoveries: [
      { id: 'd1', url: 'https://www.justice.gov/opa/pr/example' },
      { id: 'd2', url: 'https://independent.example/ice-story' },
      { id: 'd3', url: 'https://ice.gov.example/lookalike' },
    ],
  };
}

describe('federal ICE database cleanup plan', () => {
  it('selects federal publishers even when disabled, plus pages, linked reports, and discoveries', () => {
    const plan = planFederalIceCleanup(fixture());

    expect(plan.sources.map((source) => source.id)).toEqual([ICE_SOURCE, DHS_SOURCE]);
    expect(plan.pages.map((page) => page.id)).toEqual([ICE_PAGE]);
    expect(plan.reports.map((report) => report.id)).toEqual(['r1', 'r2', 'r3', 'r6']);
    expect(plan.discoveries.map((discovery) => discovery.id)).toEqual(['d1']);
  });

  it('keeps the disabled discovery sentinel and its independent draft', () => {
    const plan = planFederalIceCleanup(fixture());

    expect(plan.preservedFederalSources.map((source) => source.id)).toEqual([SENTINEL_SOURCE]);
    expect(plan.reports.map((report) => report.id)).not.toContain('r4');
    expect(plan.reports.map((report) => report.id)).not.toContain('r5');
  });

  it('is idempotent after the selected rows are gone', () => {
    const input = fixture();
    const plan = planFederalIceCleanup(input);
    const removedSourceIds = new Set(plan.sources.map((source) => source.id));
    const removedPageIds = new Set(plan.pages.map((page) => page.id));
    const removedReportIds = new Set(plan.reports.map((report) => report.id));
    const removedDiscoveryIds = new Set(plan.discoveries.map((discovery) => discovery.id));

    const again = planFederalIceCleanup({
      sources: input.sources.filter((source) => !removedSourceIds.has(source.id)),
      pages: input.pages.filter((page) => !removedPageIds.has(page.id)),
      reports: input.reports.filter((report) => !removedReportIds.has(report.id)),
      discoveries: input.discoveries.filter((discovery) => !removedDiscoveryIds.has(discovery.id)),
    });

    expect(again.sources).toEqual([]);
    expect(again.pages).toEqual([]);
    expect(again.reports).toEqual([]);
    expect(again.discoveries).toEqual([]);
    expect(again.preservedFederalSources.map((source) => source.id)).toEqual([SENTINEL_SOURCE]);
  });
});

describe('federal lane cache cleanup', () => {
  it('detects only a real federal lane, not an already-clean payload', () => {
    expect(rapidPayloadHasFederalLane({ alerts: [], community: { status: 'ok' } })).toBe(false);
    expect(rapidPayloadHasFederalLane({ officialReleases: [] })).toBe(false);
    expect(rapidPayloadHasFederalLane({ officialReleases: [{ id: 'official-1' }] })).toBe(true);
    expect(rapidPayloadHasFederalLane({ official: { itemCount: 0 } })).toBe(true);
  });

  it('clears only the federal fields and keeps community state', () => {
    const payload = {
      alerts: [{ id: 'a1' }],
      community: { status: 'ok' },
      generatedAt: '2026-12-02T00:00:00.000Z',
      officialReleases: [{ id: 'official-1' }],
      official: { status: 'ok', itemCount: 18 },
    };

    const cleaned = clearFederalLaneFromRapidPayload(payload);

    expect(cleaned.alerts).toEqual(payload.alerts);
    expect(cleaned.community).toEqual(payload.community);
    expect(cleaned.generatedAt).toBe(payload.generatedAt);
    expect(cleaned).not.toHaveProperty('officialReleases');
    expect(cleaned).not.toHaveProperty('official');
    expect(rapidPayloadHasFederalLane(cleaned)).toBe(false);
  });
});

describe('federal feed copy cleanup', () => {
  it('keeps cleanup literals aligned with the migration and retired-key baseline', () => {
    const migration = readFileSync(
      new URL(
        '../../../supabase/migrations/20261201120000_exclude_federal_ice_newsrooms.sql',
        import.meta.url
      ),
      'utf8'
    );
    const retirementMigration = readFileSync(
      new URL(
        '../../../supabase/migrations/20261203120000_remove_retired_official_feed_copy.sql',
        import.meta.url
      ),
      'utf8'
    );
    const writeGuardMigration = readFileSync(
      new URL(
        '../../../supabase/migrations/20261203130000_guard_retired_official_copy.sql',
        import.meta.url
      ),
      'utf8'
    );

    expect(migration).toContain('"officialReleases": []');
    expect(migration).toContain('Community feed');
    expect(retirementMigration).toMatch(/delete from public\.data_points/i);
    expect(writeGuardMigration).toContain('data_points_retired_official_copy_check');
    for (const prefix of RETIRED_OFFICIAL_COPY_PREFIXES) {
      expect(retirementMigration).toContain(`${prefix}%`);
      expect(writeGuardMigration).toContain(`${prefix}%`);
    }
  });

  it('identifies every retired official-section label and prefix', () => {
    expect([...SEEDED_RETIRED_COPY_KEYS]).toEqual([
      'ice.feed.official.badge',
      'ice.feed.official.link',
      'ice.feed.empty.official.title',
      'ice.feed.empty.official.body',
      'ice.rapid.sources.official.body',
      'ice.rapid.sources.official.link',
    ]);
    for (const key of SEEDED_RETIRED_COPY_KEYS) {
      expect(isRetiredFederalCopyKey(key)).toBe(true);
    }
    expect(isRetiredFederalCopyKey('ice.feed.official.future-label')).toBe(true);
    expect(isRetiredFederalCopyKey('ice.feed.empty.official.future-label')).toBe(true);
    expect(isRetiredFederalCopyKey('ice.rapid.sources.official.future-label')).toBe(true);
    expect(isRetiredFederalCopyKey('ice.header.descriptor')).toBe(false);
  });

  it('projects public rows and map through the one shared filter', () => {
    const rows = [
      { key: 'home.hero.headline', value: 'Democracy in action', label: 'Hero' },
      { key: 'ice.feed.official.badge', value: 'Official ICE release', label: 'Badge' },
      { key: 'ice.feed.official.future', value: 'future label', label: 'Future' },
      { key: 'ice.feed.empty.official.body', value: 'empty state', label: 'Empty' },
      { key: 'ice.rapid.sources.official.link', value: 'official link', label: 'Link' },
    ];

    const projected = projectPublicDataPoints(rows);

    expect(projected.rows).toEqual([rows[0]]);
    expect(projected.dataPoints).toEqual({ 'home.hero.headline': 'Democracy in action' });
  });

  it('removes official-lane wording from the three seeded labels', () => {
    expect(
      scrubFederalFeedCopy(
        'ice.header.descriptor',
        'Community + official / city-level only / not 911'
      )
    ).toBe('Community reports / city-level only / not 911');
    expect(scrubFederalFeedCopy('ice.feed.eyebrow', 'Community + official feed')).toBe(
      'Community feed'
    );

    const footer =
      "This page checks for a new public export every 2 minutes; the community source compiles its export nightly. Official releases are summarized by topic so names and case details are not reproduced; open the release for the agency's full text. They are not live enforcement locations. Source-confirmed means the reporting network's label.";
    expect(scrubFederalFeedCopy('ice.feed.footer', footer)).toBe(
      "This page checks for a new public export every 2 minutes; the community source compiles its export nightly. Source-confirmed means the reporting network's label."
    );
    expect(FEDERAL_FEED_COPY_KEYS).toEqual([
      'ice.header.descriptor',
      'ice.feed.eyebrow',
      'ice.feed.footer',
    ]);
  });
});
