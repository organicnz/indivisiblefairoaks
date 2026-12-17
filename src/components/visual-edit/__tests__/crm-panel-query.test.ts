// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
  applyCrmPanelSegment,
  buildCrmPanelContactQueryArgs,
  CRM_CONTACT_PAGE_SIZE,
  type CrmPanelContactFilterState,
  crmPanelContactFilterKey,
  crmPanelHasActiveFilters,
  segmentSummary,
} from '@/components/visual-edit/crm-panel-query';
import type { ConsentFilter, CRMContact, CRMSegment } from '@/types/unified';

function segment(overrides: Partial<CRMSegment> = {}): CRMSegment {
  return {
    id: 'seg-1',
    name: 'Volunteers',
    query: null,
    statuses: [],
    districts: [],
    tags: [],
    consent: null,
    ...overrides,
  } as CRMSegment;
}

function filters(overrides: Partial<CrmPanelContactFilterState> = {}): CrmPanelContactFilterState {
  return {
    searchQuery: '',
    consentFilter: 'all',
    statusFilter: 'all',
    selectedTag: '',
    districtFilter: '',
    appliedSegment: null,
    ...overrides,
  };
}

describe('crm-panel-query', () => {
  it('keeps the directory page size at 25', () => {
    expect(CRM_CONTACT_PAGE_SIZE).toBe(25);
  });

  describe('segmentSummary', () => {
    it('uses the all-constituents fallback for an empty segment', () => {
      expect(segmentSummary(segment())).toBe('all constituents');
    });

    it('joins query, statuses, districts, tags, and consent with middot separators', () => {
      expect(
        segmentSummary(
          segment({
            query: 'spring canvass',
            statuses: ['active_volunteer', 'donor'],
            districts: ['CA-06', 'CA-03'],
            tags: ['choir', 'night_owl'],
            consent: 'opted_in',
          })
        )
      ).toBe(
        '“spring canvass” · active_volunteer · donor · CA-06 · CA-03 · #choir · #night_owl · opted in'
      );
    });

    it('truncates long queries at 30 characters with a curly ellipsis', () => {
      const query = '12345678901234567890123456789012345';
      expect(segmentSummary(segment({ query }))).toBe(`“${query.slice(0, 30)}…\u201d`);
    });

    it('omits consent when it is all or null', () => {
      expect(segmentSummary(segment({ consent: 'all', statuses: ['donor'] }))).toBe('donor');
      expect(segmentSummary(segment({ consent: null, tags: ['choir'] }))).toBe('#choir');
    });
  });

  describe('crmPanelHasActiveFilters', () => {
    it('is false for neutral filters, including whitespace-only search and district', () => {
      expect(crmPanelHasActiveFilters(filters())).toBe(false);
      expect(crmPanelHasActiveFilters(filters({ searchQuery: '   ', districtFilter: '  ' }))).toBe(
        false
      );
    });

    it.each<[string, Partial<CrmPanelContactFilterState>]>([
      ['search', { searchQuery: 'alice' }],
      ['status', { statusFilter: 'donor' as CRMContact['status'] }],
      ['consent', { consentFilter: 'opted_out' as ConsentFilter }],
      ['tag', { selectedTag: 'choir' }],
      ['district', { districtFilter: 'CA-06' }],
      [
        'applied segment',
        {
          appliedSegment: {
            id: 'seg-1',
            name: 'Volunteers',
            statuses: [],
            districts: [],
            tags: [],
          },
        },
      ],
    ])('is true when the %s filter is set', (_label, override) => {
      expect(crmPanelHasActiveFilters(filters(override))).toBe(true);
    });
  });

  describe('buildCrmPanelContactQueryArgs', () => {
    it('builds the manual filter shape with exact trimming and undefined neutral values', () => {
      expect(
        buildCrmPanelContactQueryArgs(
          filters({
            searchQuery: '  alice ',
            consentFilter: 'opted_in',
            statusFilter: 'active_volunteer' as CRMContact['status'],
            selectedTag: 'choir',
            districtFilter: ' CA-06 ',
          })
        )
      ).toEqual({
        query: '  alice ',
        consent: 'opted_in',
        status: 'active_volunteer',
        tag: 'choir',
        district: 'CA-06',
      });
    });

    it('uses undefined for all neutral manual filters', () => {
      expect(
        buildCrmPanelContactQueryArgs(
          filters({ searchQuery: '', selectedTag: '', districtFilter: '   ' })
        )
      ).toEqual({
        query: undefined,
        consent: undefined,
        status: undefined,
        tag: undefined,
        district: undefined,
      });
    });

    it('prefers applied segment lists over manual dropdown values', () => {
      expect(
        buildCrmPanelContactQueryArgs(
          filters({
            searchQuery: 'alice',
            consentFilter: 'unasked',
            statusFilter: 'donor' as CRMContact['status'],
            selectedTag: 'choir',
            districtFilter: 'CA-06',
            appliedSegment: {
              id: 'seg-1',
              name: 'Volunteers',
              statuses: ['active_volunteer', 'organizer'],
              districts: ['CA-06', 'CA-03'],
              tags: ['choir', 'night_owl'],
            },
          })
        )
      ).toEqual({
        query: 'alice',
        consent: 'unasked',
        statusList: ['active_volunteer', 'organizer'],
        districtList: ['CA-06', 'CA-03'],
        tagList: ['choir', 'night_owl'],
      });
    });
  });

  describe('crmPanelContactFilterKey', () => {
    it('is the JSON of the query args, so paging and raw state changes stay out', () => {
      const state = filters({
        searchQuery: 'alice',
        statusFilter: 'donor' as CRMContact['status'],
      });
      expect(crmPanelContactFilterKey(state)).toBe(
        JSON.stringify(buildCrmPanelContactQueryArgs(state))
      );
      expect(crmPanelContactFilterKey(state)).not.toBe(
        crmPanelContactFilterKey(
          filters({ searchQuery: 'bob', statusFilter: 'donor' as CRMContact['status'] })
        )
      );
    });
  });

  describe('applyCrmPanelSegment', () => {
    it('returns a full replacement and reports combined multi-value dimensions', () => {
      const applied = applyCrmPanelSegment(
        segment({
          id: 'seg-multi',
          name: 'Leads',
          query: 'canvas',
          statuses: ['active_volunteer', 'organizer', 'donor'],
          districts: ['CA-06', 'CA-03'],
          tags: ['choir', 'night_owl'],
          consent: 'opted_in',
        })
      );

      expect(applied).toEqual({
        searchQuery: 'canvas',
        consentFilter: 'opted_in',
        statuses: ['active_volunteer', 'organizer', 'donor'],
        districts: ['CA-06', 'CA-03'],
        tags: ['choir', 'night_owl'],
        appliedSegment: {
          id: 'seg-multi',
          name: 'Leads',
          statuses: ['active_volunteer', 'organizer', 'donor'],
          districts: ['CA-06', 'CA-03'],
          tags: ['choir', 'night_owl'],
        },
        message: 'Segment "Leads" applied — 3 statuses, 2 districts, 2 tags combined',
      });
    });

    it('omits the combined suffix when no dimension has multiple values', () => {
      const applied = applyCrmPanelSegment(
        segment({
          id: 'seg-single',
          name: 'Choir',
          tags: ['choir'],
          consent: 'unasked',
        })
      );

      expect(applied.searchQuery).toBe('');
      expect(applied.consentFilter).toBe('unasked');
      expect(applied.statuses).toEqual([]);
      expect(applied.districts).toEqual([]);
      expect(applied.tags).toEqual(['choir']);
      expect(applied.message).toBe('Segment "Choir" applied');
    });

    it('uses neutral consent for an unknown stored consent value', () => {
      const applied = applyCrmPanelSegment(segment({ consent: 'bogus' }));
      expect(applied.consentFilter).toBe('all');
      expect(applied.message).toBe('Segment "Volunteers" applied');
    });
  });
});
