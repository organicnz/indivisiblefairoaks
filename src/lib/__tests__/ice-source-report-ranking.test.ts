// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { IceSourceReport } from '@/lib/ice-crawl-types';
import { publicSourceReport } from '@/lib/ice-source-report-publication';
import { rankWebReports } from '@/lib/ice-source-report-ranking';

function report(
  id: string,
  sourceUrl: string,
  overrides: Partial<IceSourceReport> = {}
): IceSourceReport {
  return {
    id,
    source_name: 'Test source',
    source_url: sourceUrl,
    source_title: null,
    source_published_at: null,
    source_retrieved_at: '2026-12-01T12:00:00.000Z',
    title: `Report ${id}`,
    text_content: '',
    refined_text: null,
    refined_at: null,
    city: null,
    state_code: null,
    kind: 'enforcement',
    extraction_method: 'feed',
    published_at: '2026-12-01T12:00:00.000Z',
    publication_status: 'published',
    provenance: 'crawl',
    rights_status: 'confirmed',
    summary: null,
    discovery_id: null,
    ...overrides,
  };
}

describe('rankWebReports', () => {
  it('puts city, then state, then nationwide reports first and dedupes ids', () => {
    const cityA = report('city-a', 'https://missionlocal.org/a');
    const cityB = report('city-b', 'https://example.com/a');
    const stateA = report('state-a', 'https://documentedny.com/a');
    const stateB = report('state-b', 'https://example.com/b');
    const nationwideA = report('nationwide-a', 'https://example.com/c');
    const nationwideB = report('nationwide-b', 'https://capradio.org/d');

    const result = rankWebReports({
      cityReports: [cityB, cityA],
      // A state query commonly returns the city row too; it must appear once.
      stateReports: [stateB, cityA, stateA],
      nationwide: [nationwideA, nationwideB],
    });

    expect(result.reports.map(({ id }) => id)).toEqual([
      'city-a',
      'city-b',
      'state-a',
      'state-b',
      'nationwide-b',
      'nationwide-a',
    ]);
    expect(result.localCount).toBe(4);
  });

  it('keeps a single sparse-state report ahead of the nationwide fallback', () => {
    const local = report('nc-local', 'https://enlacelatinonc.org/report', {
      city: 'Charlotte',
      state_code: 'NC',
    });
    const nationwide = Array.from({ length: 12 }, (_, index) =>
      report(`nationwide-${index}`, `https://example.com/${index}`)
    );

    const result = rankWebReports({
      cityReports: [],
      stateReports: [local],
      nationwide,
    });

    expect(result.reports[0]?.id).toBe('nc-local');
    expect(result.reports).toHaveLength(12);
    expect(result.localCount).toBe(1);
  });

  it('returns the nationwide list unchanged when there is no usable location', () => {
    const nationwide = [
      report('national-1', 'https://example.com/1'),
      report('national-2', 'https://documentedny.com/2'),
    ];

    const result = rankWebReports({
      cityReports: [],
      stateReports: [],
      nationwide,
    });

    expect(result.reports.map(({ id }) => id)).toEqual(['national-2', 'national-1']);
    expect(result.localCount).toBe(0);
  });

  it('preserves community priority after the public projection', () => {
    const community = publicSourceReport(
      report('community', 'https://missionlocal.org/story?phone=916-555-1212')
    );
    const other = publicSourceReport(
      report('other', 'https://example.com/story?email=tipline@example.org')
    );

    const result = rankWebReports({
      cityReports: [],
      stateReports: [],
      nationwide: [other, community],
    });

    expect(result.reports.map(({ id }) => id)).toEqual(['community', 'other']);
    expect(result.reports[0]?.source_url).not.toContain('916-555-1212');
  });

  it('bounds the merged list without dropping the local-first order', () => {
    const local = Array.from({ length: 15 }, (_, index) =>
      report(`local-${index}`, `https://example.com/local-${index}`)
    );
    const nationwide = Array.from({ length: 5 }, (_, index) =>
      report(`nationwide-${index}`, `https://example.com/national-${index}`)
    );

    const result = rankWebReports({
      cityReports: local.slice(0, 5),
      stateReports: local.slice(5),
      nationwide,
      limit: 12,
    });

    expect(result.reports).toHaveLength(12);
    expect(result.reports.every(({ id }) => id.startsWith('local-'))).toBe(true);
    expect(result.localCount).toBe(15);
  });
});
