import { CONTENT_TYPES, type ContentType } from '@/lib/content';

/**
 * The one URL and query-param contract for the admin Pages & Posts list.
 *
 * `/admin/content` reads its filters on the server (`page.tsx` ->
 * `getContentList`) and writes them back from the client (`ContentList` filter
 * controls and pagination links). Field names, defaults, validation and href
 * encoding live here so a link, a form filter and the server query cannot
 * disagree about what `status`, `type`, `q`, `hide` or `page` mean.
 *
 * It owns parameter parsing and href construction only. It does not fetch rows,
 * authorize the admin, render or style the list, or own empty-state and
 * pagination copy.
 */
export type ContentListStatus = 'all' | 'publish' | 'draft';
export type ContentListType = 'all' | ContentType;

export interface ContentListFilters {
  status: ContentListStatus;
  type: ContentListType;
  query: string;
  page: number;
  hideUnreachable: boolean;
}

export interface ContentListRawParams {
  status?: string | null;
  type?: string | null;
  q?: string | null;
  page?: string | null;
  hide?: string | null;
}

export type ContentListHrefFilters = Omit<ContentListFilters, 'page'>;

function parseContentListPage(value: string | null | undefined): number {
  return Math.max(1, Number.parseInt(value ?? '1', 10) || 1);
}

export function normalizeContentListStatus(value: string | null | undefined): ContentListStatus {
  return value === 'publish' || value === 'draft' ? value : 'all';
}

export function normalizeContentListType(value: string | null | undefined): ContentListType {
  return CONTENT_TYPES.find((option) => option === value) ?? 'all';
}

export function parseContentListParams(
  params: ContentListRawParams,
  options: { hideUnreachable?: boolean } = {}
): ContentListFilters {
  return {
    status: normalizeContentListStatus(params.status),
    type: normalizeContentListType(params.type),
    query: (params.q ?? '').trim(),
    page: parseContentListPage(params.page),
    hideUnreachable: params.hide === 'unreachable' || Boolean(options.hideUnreachable),
  };
}

export function parseContentListSearchParams(
  searchParams: Pick<URLSearchParams, 'get'>,
  options: { hideUnreachable?: boolean } = {}
): ContentListFilters {
  return parseContentListParams(
    {
      status: searchParams.get('status'),
      type: searchParams.get('type'),
      q: searchParams.get('q'),
      page: searchParams.get('page'),
      hide: searchParams.get('hide'),
    },
    options
  );
}

export function contentListHref(
  filters: ContentListHrefFilters,
  options: { page?: number } = {}
): string {
  const params = new URLSearchParams();
  const status = normalizeContentListStatus(filters.status);
  const type = normalizeContentListType(filters.type);
  if (status !== 'all') params.set('status', status);
  if (type !== 'all') params.set('type', type);
  const query = filters.query.trim();
  if (query) params.set('q', query);
  if (filters.hideUnreachable) params.set('hide', 'unreachable');
  if (options.page !== undefined) {
    params.set('page', String(parseContentListPage(String(options.page))));
  }
  const queryString = params.toString();
  return queryString ? `/admin/content?${queryString}` : '/admin/content';
}
