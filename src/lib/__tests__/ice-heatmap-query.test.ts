// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getIceHeatmapSnapshot } from '@/lib/queries/ice-heatmap';
import { iceHeatmapFixtureSnapshot } from '@/lib/queries/ice-heatmap-fixture';

/**
 * The production read behind `/ice-alerts` and `/api/ice-heatmap`.
 *
 * The e2e build serves the verified fixture (see
 * `src/lib/queries/ice-heatmap-fixture.ts`), so these assertions are what keeps
 * the Supabase path — its table names, its release filter, the stable order that
 * range pagination depends on, and the invariants that make a partial release
 * fatal — from regressing unobserved.
 */
const { fakeEnv, createPublicClient, cacheLife, cacheTag } = vi.hoisted(() => ({
  fakeEnv: { NEXT_E2E_BUILD: undefined as 'true' | undefined },
  createPublicClient: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));

vi.mock('@/lib/env', () => ({ env: fakeEnv }));
vi.mock('next/cache', () => ({ cacheLife, cacheTag }));
vi.mock('@/lib/supabase-server', () => ({ createPublicClient }));

type QueryError = { message: string } | null;
type Order = [column: string, options: { ascending: boolean }];

function releaseRow(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'release-1',
    generated_at: '2026-11-14',
    period_start: '2022-10-01',
    period_end: '2026-08-06',
    source_name: 'Deportation Data Project',
    source_url: 'https://deportationdata.org/data/processed/ice.html',
    source_data_url: 'https://github.com/deportationdata/ice',
    source_release: 'Latest available release',
    source_citation: 'FOIA release processed by DDP',
    license: 'CC0 1.0',
    coordinate_source: 'Census Gazetteer',
    coordinate_url: 'https://www.census.gov/geographies/reference-files/2025',
    raw_records: 100,
    duplicate_rows_removed: 0,
    records: 100,
    records_with_us_city: 100,
    mapped_records: 100,
    unmapped_city_records: 0,
    records_without_usable_city: 0,
    mapped_cities: 2,
    mapped_share_of_city_tagged: 1,
    mapped_share_of_all: 1,
    max_city_count: 60,
    sha256: 'a'.repeat(64),
    method: 'method',
    release_checked_at: '2026-11-15',
    release_note: 'note',
    ...overrides,
  };
}

function releaseQuery(result: { data: unknown; error: QueryError }) {
  const calls = {
    select: [] as string[],
    order: [] as Order[],
    limit: [] as number[],
    abortSignal: [] as AbortSignal[],
  };
  const builder: Record<string, ReturnType<typeof vi.fn>> = {};
  builder.select = vi.fn((columns: string) => {
    calls.select.push(columns);
    return builder;
  });
  builder.order = vi.fn((column: string, options: { ascending: boolean }) => {
    calls.order.push([column, options]);
    return builder;
  });
  builder.limit = vi.fn((count: number) => {
    calls.limit.push(count);
    return builder;
  });
  builder.abortSignal = vi.fn((signal: AbortSignal) => {
    calls.abortSignal.push(signal);
    return builder;
  });
  builder.maybeSingle = vi.fn(async () => result);
  return { builder, calls };
}

function cityRows(count: number): Record<string, unknown>[] {
  return Array.from({ length: count }, (_, index) => ({
    city: `City ${index}`,
    state: 'CALIFORNIA',
    state_code: 'CA',
    lat: 34 + (index % 100) / 100,
    lng: -120 + (index % 100) / 100,
    arrest_count: 1,
  }));
}

function citiesQuery(rows: Record<string, unknown>[], error: QueryError = null) {
  const ranges: Array<[number, number]> = [];
  const eqCalls: Array<[column: string, value: unknown]> = [];
  const orders: Order[] = [];
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn((column: string, value: unknown) => {
      eqCalls.push([column, value]);
      return builder;
    }),
    order: vi.fn((column: string, options: { ascending: boolean }) => {
      orders.push([column, options]);
      return builder;
    }),
    abortSignal: vi.fn(() => builder),
    range: vi.fn(async (from: number, to: number) => {
      ranges.push([from, to]);
      return { data: rows.slice(from, to + 1), error };
    }),
  };
  return { builder, ranges, eqCalls, orders };
}

/** Installs the client and returns the table names `from()` was called with. */
function install(options: { release: unknown; cities: unknown }): string[] {
  const tables: string[] = [];
  createPublicClient.mockReturnValue({
    from: (table: string) => {
      tables.push(table);
      if (table === 'ice_heatmap_releases') return options.release;
      if (table === 'ice_heatmap_cities') return options.cities;
      throw new Error(`Unexpected table: ${table}`);
    },
  });
  return tables;
}

describe('getIceHeatmapSnapshot', () => {
  beforeEach(() => {
    fakeEnv.NEXT_E2E_BUILD = undefined;
    createPublicClient.mockReset();
  });

  it('pages every city in release order and maps the snapshot', async () => {
    const release = releaseQuery({
      data: releaseRow({ mapped_cities: 1_500, mapped_records: 1_500, max_city_count: 1 }),
      error: null,
    });
    const cities = citiesQuery(cityRows(1_500));
    const tables = install({ release: release.builder, cities: cities.builder });

    const snapshot = await getIceHeatmapSnapshot();

    expect(snapshot.cities).toHaveLength(1_500);
    expect(snapshot.cities[0]).toMatchObject({ city: 'City 0', stateCode: 'CA', count: 1 });
    expect(snapshot.meta).toEqual({
      generatedAt: '2026-11-14',
      releaseCheckedAt: '2026-11-15',
      releaseNote: 'note',
      periodStart: '2022-10-01',
      periodEnd: '2026-08-06',
      sourceName: 'Deportation Data Project',
      sourceUrl: 'https://deportationdata.org/data/processed/ice.html',
      sourceDataUrl: 'https://github.com/deportationdata/ice',
      sourceRelease: 'Latest available release',
      sourceCitation: 'FOIA release processed by DDP',
      license: 'CC0 1.0',
      coordinateSource: 'Census Gazetteer',
      coordinateUrl: 'https://www.census.gov/geographies/reference-files/2025',
      rawRecords: 100,
      duplicateRowsRemoved: 0,
      records: 100,
      recordsWithUsCity: 100,
      mappedRecords: 1_500,
      unmappedCityRecords: 0,
      recordsWithoutUsableCity: 0,
      mappedCities: 1_500,
      mappedShareOfCityTagged: 1,
      mappedShareOfAll: 1,
      maxCityCount: 1,
      sha256: 'a'.repeat(64),
      method: 'method',
    });
    expect(tables).toEqual(['ice_heatmap_releases', 'ice_heatmap_cities', 'ice_heatmap_cities']);
    expect(cities.ranges).toEqual([
      [0, 999],
      [1_000, 1_999],
    ]);
    expect(release.calls.select).toHaveLength(1);
    expect(release.calls.select[0]).toContain('mapped_cities');
    expect(release.calls.order).toEqual([
      ['period_end', { ascending: false }],
      ['generated_at', { ascending: false }],
    ]);
    expect(release.calls.limit).toEqual([1]);
    expect(release.calls.abortSignal).toHaveLength(1);
    expect(cities.eqCalls).toEqual([
      ['release_id', 'release-1'],
      ['release_id', 'release-1'],
    ]);
    expect(cities.orders).toEqual([
      ['arrest_count', { ascending: false }],
      ['state_code', { ascending: true }],
      ['city', { ascending: true }],
      ['arrest_count', { ascending: false }],
      ['state_code', { ascending: true }],
      ['city', { ascending: true }],
    ]);
  });

  it('skips the city read when the release maps no cities', async () => {
    const release = releaseQuery({
      data: releaseRow({
        records_with_us_city: 0,
        mapped_cities: 0,
        mapped_records: 0,
        max_city_count: 0,
      }),
      error: null,
    });
    const cities = citiesQuery([]);
    const tables = install({ release: release.builder, cities: cities.builder });

    const snapshot = await getIceHeatmapSnapshot();

    expect(snapshot.cities).toEqual([]);
    expect(snapshot.meta.mappedCities).toBe(0);
    expect(snapshot.meta.maxCityCount).toBe(0);
    expect(tables).toEqual(['ice_heatmap_releases']);
    expect(cities.ranges).toEqual([]);
  });

  it('probes one page past an exact multiple of the page size', async () => {
    const cities = citiesQuery(cityRows(1_000));
    install({
      release: releaseQuery({
        data: releaseRow({ mapped_cities: 1_000, mapped_records: 1_000, max_city_count: 1 }),
        error: null,
      }).builder,
      cities: cities.builder,
    });

    const snapshot = await getIceHeatmapSnapshot();

    expect(snapshot.cities).toHaveLength(1_000);
    expect(cities.ranges).toEqual([
      [0, 999],
      [1_000, 1_999],
    ]);
  });

  it('refuses a release read error', async () => {
    install({
      release: releaseQuery({ data: null, error: { message: 'boom' } }).builder,
      cities: citiesQuery([]).builder,
    });

    await expect(getIceHeatmapSnapshot()).rejects.toThrow(
      'Unable to read the ICE heat-map release: boom'
    );
  });

  it('refuses a deployment with no published release', async () => {
    install({
      release: releaseQuery({ data: null, error: null }).builder,
      cities: citiesQuery([]).builder,
    });

    await expect(getIceHeatmapSnapshot()).rejects.toThrow(
      'No published ICE heat-map release is available'
    );
  });

  it('refuses a city read error', async () => {
    install({
      release: releaseQuery({ data: releaseRow(), error: null }).builder,
      cities: citiesQuery([], { message: 'cities down' }).builder,
    });

    await expect(getIceHeatmapSnapshot()).rejects.toThrow(
      'Unable to read ICE heat-map cities: cities down'
    );
  });

  it('refuses a non-integer release field', async () => {
    install({
      release: releaseQuery({ data: releaseRow({ mapped_records: 1.5 }), error: null }).builder,
      cities: citiesQuery([]).builder,
    });

    await expect(getIceHeatmapSnapshot()).rejects.toThrow('non-integer mapped_records');
  });

  it('refuses a non-numeric release field', async () => {
    install({
      release: releaseQuery({ data: releaseRow({ mapped_cities: 'many' }), error: null }).builder,
      cities: citiesQuery([]).builder,
    });

    await expect(getIceHeatmapSnapshot()).rejects.toThrow('invalid mapped_cities');
  });

  it('refuses fewer city rows than the release declares', async () => {
    install({
      release: releaseQuery({ data: releaseRow({ mapped_cities: 3 }), error: null }).builder,
      cities: citiesQuery(cityRows(2)).builder,
    });

    await expect(getIceHeatmapSnapshot()).rejects.toThrow(
      'ICE heat-map snapshot has 2 city rows, expected 3'
    );
  });

  it('refuses more city rows than the release declares', async () => {
    install({
      release: releaseQuery({ data: releaseRow({ mapped_cities: 1 }), error: null }).builder,
      cities: citiesQuery(cityRows(2)).builder,
    });

    await expect(getIceHeatmapSnapshot()).rejects.toThrow(
      'more city rows than its mapped_cities total (1)'
    );
  });

  it('refuses city totals that do not add up to the release total', async () => {
    install({
      release: releaseQuery({ data: releaseRow({ mapped_records: 3 }), error: null }).builder,
      cities: citiesQuery(cityRows(2)).builder,
    });

    await expect(getIceHeatmapSnapshot()).rejects.toThrow('city totals add to 2, expected 3');
  });

  it('refuses a max city total that disagrees with the rows', async () => {
    install({
      release: releaseQuery({
        data: releaseRow({ mapped_records: 2, max_city_count: 60 }),
        error: null,
      }).builder,
      cities: citiesQuery(cityRows(2)).builder,
    });

    await expect(getIceHeatmapSnapshot()).rejects.toThrow('max city total is 1, expected 60');
  });

  it('refuses duplicate city/state keys', async () => {
    const duplicate = cityRows(1).concat(cityRows(1));
    install({
      release: releaseQuery({
        data: releaseRow({ mapped_cities: 2, mapped_records: 2, max_city_count: 1 }),
        error: null,
      }).builder,
      cities: citiesQuery(duplicate).builder,
    });

    await expect(getIceHeatmapSnapshot()).rejects.toThrow(
      'ICE heat-map snapshot contains duplicate city/state keys'
    );
  });

  it('serves the verified fixture without touching the client in an e2e build', async () => {
    fakeEnv.NEXT_E2E_BUILD = 'true';

    const snapshot = await getIceHeatmapSnapshot();

    expect(snapshot).toBe(iceHeatmapFixtureSnapshot);
    expect(createPublicClient).not.toHaveBeenCalled();
  });
});
