import { filtersFromSegment, splitActiveValues } from '@/lib/crm-filters';
import type { ConsentDecision, ConsentFilter, CRMContact, CRMSegment } from '@/types/unified';

/** The directory read and the pagination controls must agree on this size. */
export const CRM_CONTACT_PAGE_SIZE = 25;

export interface CrmPanelAppliedSegment {
  id: string;
  name: string;
  statuses: string[];
  districts: string[];
  tags: string[];
}

export interface CrmPanelContactFilterState {
  searchQuery: string;
  consentFilter: ConsentFilter;
  statusFilter: CRMContact['status'] | 'all';
  selectedTag: string;
  districtFilter: string;
  appliedSegment: CrmPanelAppliedSegment | null;
}

export interface CrmPanelContactQueryArgs {
  query?: string;
  consent?: ConsentDecision;
  status?: string;
  statusList?: string[];
  district?: string;
  districtList?: string[];
  tag?: string;
  tagList?: string[];
}

export interface CrmPanelSegmentApplication {
  searchQuery: string;
  consentFilter: ConsentFilter;
  statuses: string[];
  districts: string[];
  tags: string[];
  appliedSegment: CrmPanelAppliedSegment;
  message: string;
}

/*
 * What a segment row will actually apply, in the row itself. The label used to
 * show only the text query while the apply path set only the text query — both
 * halves agreed and both were wrong for a segment saved with chips.
 */
export function segmentSummary(segment: CRMSegment): string {
  const f = filtersFromSegment(segment);
  const parts = [
    ...(f.query ? [`“${f.query.slice(0, 30)}${f.query.length > 30 ? '…' : ''}”`] : []),
    ...splitActiveValues(f.status),
    ...splitActiveValues(f.district),
    ...splitActiveValues(f.tag).map((t) => `#${t}`),
    ...(f.consent === 'all' ? [] : [f.consent.replace('_', ' ')]),
  ];
  return parts.length > 0 ? parts.join(' · ') : 'all constituents';
}

export function crmPanelHasActiveFilters(filters: CrmPanelContactFilterState): boolean {
  return Boolean(
    filters.searchQuery.trim() ||
      filters.statusFilter !== 'all' ||
      filters.consentFilter !== 'all' ||
      filters.selectedTag ||
      filters.districtFilter.trim() ||
      filters.appliedSegment !== null
  );
}

/*
 * The set on screen, for the directory read and the CSV export alike. The
 * export used to rebuild its own args from the dropdowns and so dropped the
 * consent filter — and would now drop an applied segment too. One builder,
 * two callers.
 */
export function buildCrmPanelContactQueryArgs(
  filters: CrmPanelContactFilterState
): CrmPanelContactQueryArgs {
  return {
    query: filters.searchQuery || undefined,
    consent: filters.consentFilter === 'all' ? undefined : filters.consentFilter,
    ...(filters.appliedSegment
      ? {
          statusList: filters.appliedSegment.statuses,
          districtList: filters.appliedSegment.districts,
          tagList: filters.appliedSegment.tags,
        }
      : {
          status: filters.statusFilter === 'all' ? undefined : filters.statusFilter,
          tag: filters.selectedTag || undefined,
          district: filters.districtFilter.trim() || undefined,
        }),
  };
}

/**
 * The read args identify the visible set; page is added only by the directory
 * read, so paging keeps the bulk selection while any filter change clears it.
 */
export function crmPanelContactFilterKey(filters: CrmPanelContactFilterState): string {
  return JSON.stringify(buildCrmPanelContactQueryArgs(filters));
}

/*
 * A saved segment as the directory filter — a full replacement, like the
 * admin directory. The old handler set only the text query, so a segment
 * saved with status, district, tag or consent chips silently became a text
 * search: the wrong set of people with no error. The lists ride the `*List`
 * action params because the single-value dropdowns cannot hold them.
 */
export function applyCrmPanelSegment(segment: CRMSegment): CrmPanelSegmentApplication {
  const next = filtersFromSegment(segment);
  const statuses = splitActiveValues(next.status);
  const districts = splitActiveValues(next.district);
  const tags = splitActiveValues(next.tag);
  const multi = [
    statuses.length > 1 ? `${statuses.length} statuses` : '',
    districts.length > 1 ? `${districts.length} districts` : '',
    tags.length > 1 ? `${tags.length} tags` : '',
  ].filter(Boolean);
  return {
    searchQuery: next.query,
    consentFilter: next.consent,
    statuses,
    districts,
    tags,
    appliedSegment: {
      id: segment.id,
      name: segment.name,
      statuses,
      districts,
      tags,
    },
    message:
      multi.length > 0
        ? `Segment "${segment.name}" applied — ${multi.join(', ')} combined`
        : `Segment "${segment.name}" applied`,
  };
}
