// @vitest-environment node

import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { contactArb, containsRawContact } from '@/lib/__tests__/fixtures/ice-source-report-contact';
import { visitorCdnProvider, visitorReportPlace } from '@/lib/geo/visitor-place';
import { sourceReportPlace, sourceReportPlaceLabel } from '@/lib/ice-source-report-place';
import {
  DEFAULT_ICE_SOURCE_REPORT_FILTERS,
  hasIceSourceReportFilters,
  iceSourceReportArchiveHref,
  iceSourceReportCityLevelTitle,
  iceSourceReportDisplayTitle,
  iceSourceReportExportHref,
  iceSourceReportFilterParams,
  normalizeIceSourceReportCity,
  normalizeIceSourceReportQuery,
  parseIceSourceReportFilters,
  readIceSourceReportParam,
} from '@/lib/ice-source-report-search';

describe('source report search filters', () => {
  it('normalizes a term and strips PostgREST filter syntax', () => {
    expect(normalizeIceSourceReportQuery('  Sacramento, (CA)%  ')).toBe('Sacramento CA');
    expect(normalizeIceSourceReportQuery('a'.repeat(120))).toHaveLength(80);
    expect(normalizeIceSourceReportQuery(null)).toBe('');
  });

  it('normalizes the first value of an array-shaped query and rejects an empty one', () => {
    expect(normalizeIceSourceReportQuery(['  Sacramento, (CA)%  ', 'ignored'])).toBe(
      'Sacramento CA'
    );
    expect(normalizeIceSourceReportQuery([])).toBe('');
  });

  it('normalizes a city while keeping apostrophes and periods', () => {
    expect(normalizeIceSourceReportCity("  O'Fallon, MO%  ")).toBe("O'Fallon MO");
    expect(normalizeIceSourceReportCity('  West St. Paul, MN  ')).toBe('West St. Paul MN');
    expect(normalizeIceSourceReportCity('Sacramento')).toBe('Sacramento');
    expect(normalizeIceSourceReportCity(null)).toBe('');
  });

  it('normalizes the first value of an array-shaped city and rejects an empty one', () => {
    expect(normalizeIceSourceReportCity(["  O'Fallon, MO%  ", 'ignored'])).toBe("O'Fallon MO");
    expect(normalizeIceSourceReportCity([])).toBe('');
  });

  it('cleans punctuation that leaks into a displayed city label', () => {
    expect(sourceReportPlace('New York-', 'NY')).toBe('New York, NY');
    expect(sourceReportPlace("Dallas'", null)).toBe('Dallas');
    expect(sourceReportPlaceLabel('New York-', 'NY')).toBe('New York, NY');
    expect(sourceReportPlaceLabel(null, 'CA')).toBe('CA');
    expect(sourceReportPlaceLabel(null, null)).toBe('Location not stated');
  });

  it('keeps an address-shaped headline when it is a real source title', () => {
    expect(
      iceSourceReportDisplayTitle({
        title: 'Source report: 4087 Palm Beach Blvd Fort Myers FL 33916',
        kind: 'enforcement',
        city: 'Fort Myers',
        state_code: 'FL',
      })
    ).toBe('Source report · Enforcement in Fort Myers, FL');

    expect(
      iceSourceReportDisplayTitle({
        title: '230 S Alvarado St Los Angeles Ca 90057 At least one person detained',
        kind: 'detention',
        city: 'Los Angeles',
        state_code: 'CA',
      })
    ).toBe('230 S Alvarado St Los Angeles Ca 90057 At least one person detained');
  });

  it('keeps street-shaped titles for the location line to explain', () => {
    for (const title of [
      '123 Oak Terrace',
      '123 Main, Vista',
      'ICE near Main and Oak',
      'ICE at Main & Oak',
      'ICE at Main and 5th',
      'ICE at 5th and Main Street',
      'ICE closed 123 Main',
      'Main and Oak closed',
      'Main Street',
    ]) {
      expect(
        iceSourceReportDisplayTitle({
          title,
          kind: 'enforcement',
          city: 'Vista',
          state_code: 'CA',
        })
      ).toBe(title);
    }
  });

  it('redacts contact details from a displayed source headline', () => {
    expect(
      iceSourceReportDisplayTitle({
        title: 'Call 916-555-1212 or email tipline@example.org for information',
        kind: 'other',
        city: 'Vista',
        state_code: 'CA',
      })
    ).toBe('Call [phone number withheld] or email [email withheld] for information');
  });

  it('keeps city-watch titles city-level and removes contacts', () => {
    expect(
      iceSourceReportCityLevelTitle({
        title: '230 S Alvarado St Los Angeles Ca 90057 At least one person detained',
        kind: 'enforcement',
        city: 'Los Angeles',
        state_code: 'CA',
      })
    ).toBe('Source report · Enforcement in Los Angeles, CA');

    expect(
      iceSourceReportCityLevelTitle({
        title: '2500 block of Alvarado',
        kind: 'enforcement',
        city: 'Los Angeles',
        state_code: 'CA',
      })
    ).toBe('Source report · Enforcement in Los Angeles, CA');

    expect(
      iceSourceReportCityLevelTitle({
        title: 'Call 916-555-1212 for information',
        kind: 'other',
        city: 'Vista',
        state_code: 'CA',
      })
    ).toBe('Call [phone number withheld] for information');
  });

  it('redacts contacts from a publisher-supplied place label and its fallback title', () => {
    const city = 'Call 916–555–1212 or tipline@example.org';
    const label = sourceReportPlaceLabel(city, 'CA');

    expect(label).toContain('[phone number withheld]');
    expect(label).toContain('[email withheld]');
    expect(label).not.toContain('916–555–1212');
    expect(label).not.toContain('tipline@example.org');

    const title = iceSourceReportDisplayTitle({
      title: 'Source report: unknown location',
      kind: 'other',
      city,
      state_code: 'CA',
    });
    expect(title).not.toContain('916–555–1212');
    expect(title).not.toContain('tipline@example.org');
  });

  it('keeps a real source headline and supplies a safe fallback without a place', () => {
    expect(
      iceSourceReportDisplayTitle({
        title: 'ICE announces new field office guidance',
        kind: 'other',
        city: null,
        state_code: null,
      })
    ).toBe('ICE announces new field office guidance');

    expect(
      iceSourceReportDisplayTitle({
        title: 'Source report: unknown location',
        kind: 'other',
        city: null,
        state_code: null,
      })
    ).toBe('Source report · Other');
  });

  it('accepts only known kinds and state codes', () => {
    expect(
      parseIceSourceReportFilters(
        new URLSearchParams({ q: 'santa ana', kind: 'detention', state: 'ca' })
      )
    ).toEqual({ query: 'santa ana', kind: 'detention', stateCode: 'CA', city: '' });

    expect(parseIceSourceReportFilters({ kind: 'not-a-kind', state: 'ZZ' })).toEqual({
      query: '',
      kind: 'all',
      stateCode: '',
      city: '',
    });
  });

  it('reads the first repeated param and an absent array directly', () => {
    expect(readIceSourceReportParam({ q: ['Oakland', 'ignored'] }, 'q')).toBe('Oakland');
    expect(readIceSourceReportParam({ q: [] }, 'q')).toBe('');
    expect(readIceSourceReportParam({}, 'q')).toBe('');
    expect(readIceSourceReportParam({ q: null }, 'q')).toBe('');
    expect(readIceSourceReportParam({ q: 'Oakland' }, 'q')).toBe('Oakland');
    expect(readIceSourceReportParam(new URLSearchParams('q=Oakland&q=ignored'), 'q')).toBe(
      'Oakland'
    );
  });

  it('reads repeated params and empty arrays without inventing a filter', () => {
    expect(
      parseIceSourceReportFilters({
        q: ['Oakland', 'ignored'],
        kind: ['detention', 'ignored'],
        state: ['ca', 'ignored'],
        city: ['Oakland', 'ignored'],
      })
    ).toEqual({
      query: 'Oakland',
      kind: 'detention',
      stateCode: 'CA',
      city: 'Oakland',
    });

    expect(parseIceSourceReportFilters({ q: [], kind: [], state: [], city: [] })).toEqual(
      DEFAULT_ICE_SOURCE_REPORT_FILTERS
    );
  });

  it('detects every active filter and omits empty query parameters', () => {
    const empty = DEFAULT_ICE_SOURCE_REPORT_FILTERS;
    expect(hasIceSourceReportFilters(empty)).toBe(false);
    expect(
      hasIceSourceReportFilters({
        query: 'oakland',
        kind: 'detention',
        stateCode: 'CA',
        city: 'Oakland',
      })
    ).toBe(true);
    for (const filters of [
      { ...empty, query: 'oakland' },
      { ...empty, kind: 'detention' as const },
      { ...empty, stateCode: 'CA' },
      { ...empty, city: 'Oakland' },
    ]) {
      expect(hasIceSourceReportFilters(filters)).toBe(true);
    }

    expect(iceSourceReportFilterParams(empty).toString()).toBe('');
    expect(iceSourceReportArchiveHref(empty)).toBe('/ice-alerts/web-reports');
    expect(iceSourceReportExportHref('json', empty)).toBe(
      '/api/ice-source-reports/export?format=json'
    );
  });

  it('round-trips filters into archive and export links', () => {
    const filters = parseIceSourceReportFilters({
      q: 'oakland',
      kind: 'enforcement',
      state: 'CA',
      city: 'Oakland',
    });

    expect(iceSourceReportArchiveHref(filters, 3)).toBe(
      '/ice-alerts/web-reports?q=oakland&kind=enforcement&state=CA&city=Oakland&page=3'
    );
    expect(iceSourceReportExportHref('xml', filters)).toBe(
      '/api/ice-source-reports/export?q=oakland&kind=enforcement&state=CA&city=Oakland&format=xml'
    );
  });
});

describe('source report title privacy invariants', () => {
  it('never emits a phone or email in either title projection', () => {
    fc.assert(
      fc.property(contactArb(), fc.string({ maxLength: 30 }), (details, prose) => {
        const title = `${prose} ${details} for information`;
        const report = { title, kind: 'other' as const, city: 'Vista', state_code: 'CA' };
        const shown = [iceSourceReportDisplayTitle(report), iceSourceReportCityLevelTitle(report)];

        for (const value of shown) {
          expect(value).not.toContain(details);
          expect(containsRawContact(value)).toBe(false);
        }
      }),
      { numRuns: 100, seed: 20261203 }
    );
  });

  it('never emits a contact from a publisher-supplied city label', () => {
    fc.assert(
      fc.property(contactArb(), fc.string({ maxLength: 20 }), (details, prose) => {
        const label = sourceReportPlaceLabel(`${prose} ${details}`, 'CA');

        expect(label).not.toContain(details);
        expect(containsRawContact(label)).toBe(false);
      }),
      { numRuns: 100, seed: 20261203 }
    );
  });
});

describe('visitorReportPlace', () => {
  it('uses coarse CDN city and state and falls back when location is missing or outside coverage', () => {
    expect(
      visitorReportPlace(
        new Headers({
          'x-vercel-ip-country': 'US',
          'x-vercel-ip-country-region': 'CA',
          'x-vercel-ip-city': 'Fair%20Oaks',
        }),
        'vercel-ip'
      )
    ).toMatchObject({ stateCode: 'CA', city: 'Fair Oaks' });
    expect(
      visitorReportPlace(
        new Headers({
          'cf-ipcountry': 'US',
          'cf-region-code': 'NY',
          'cf-ipcity': 'New York',
        }),
        'cloudflare-ip'
      )
    ).toMatchObject({ stateCode: 'NY', city: 'New York' });
    expect(
      visitorReportPlace(
        new Headers({ 'cf-ipcountry': 'CA', 'cf-region-code': 'BC' }),
        'cloudflare-ip'
      )
    ).toBeNull();
    expect(visitorReportPlace(new Headers(), 'cloudflare-ip')).toBeNull();
  });

  it('selects the location provider from the runtime, not a spoofable request header', () => {
    expect(visitorCdnProvider({})).toBe('cloudflare-ip');
    expect(visitorCdnProvider({ VERCEL: '1' })).toBe('vercel-ip');
    expect(
      visitorReportPlace(
        new Headers({
          'x-vercel-ip-country': 'US',
          'x-vercel-ip-country-region': 'CA',
          'x-vercel-ip-city': 'Sacramento',
        }),
        'cloudflare-ip'
      )
    ).toBeNull();
  });
});
