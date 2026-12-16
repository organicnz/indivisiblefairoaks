// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  contentListHref,
  normalizeContentListStatus,
  normalizeContentListType,
  parseContentListParams,
  parseContentListSearchParams,
} from '@/components/admin/content/content-list-params';

describe('normalizeContentListStatus and normalizeContentListType', () => {
  it('keeps valid values and falls back to all for anything else', () => {
    expect(normalizeContentListStatus('publish')).toBe('publish');
    expect(normalizeContentListStatus('draft')).toBe('draft');
    expect(normalizeContentListStatus('bogus')).toBe('all');
    expect(normalizeContentListStatus(null)).toBe('all');
    expect(normalizeContentListType('post')).toBe('post');
    expect(normalizeContentListType('page')).toBe('page');
    expect(normalizeContentListType('bogus')).toBe('all');
    expect(normalizeContentListType(undefined)).toBe('all');
  });
});

describe('parseContentListParams', () => {
  it('returns the unfiltered first page for empty params', () => {
    expect(parseContentListParams({})).toEqual({
      status: 'all',
      type: 'all',
      query: '',
      page: 1,
      hideUnreachable: false,
    });
  });

  it('accepts valid filters and trims the search query', () => {
    expect(
      parseContentListParams({
        status: 'draft',
        type: 'post',
        q: '  meeting notes  ',
        page: '3',
        hide: 'unreachable',
      })
    ).toEqual({
      status: 'draft',
      type: 'post',
      query: 'meeting notes',
      page: 3,
      hideUnreachable: true,
    });
  });

  it('normalizes invalid status, type and unreachable values to defaults', () => {
    expect(
      parseContentListParams({
        status: 'bogus',
        type: 'bogus',
        q: '   ',
        page: '0',
        hide: 'other',
      })
    ).toEqual({
      status: 'all',
      type: 'all',
      query: '',
      page: 1,
      hideUnreachable: false,
    });
  });

  it('clamps non-numeric and negative pages to the first page', () => {
    expect(parseContentListParams({ page: 'abc' }).page).toBe(1);
    expect(parseContentListParams({ page: '-4' }).page).toBe(1);
    expect(parseContentListParams({ page: null }).page).toBe(1);
  });

  it('keeps the fallback unreachable filter when the URL omits hide', () => {
    expect(parseContentListParams({}, { hideUnreachable: true }).hideUnreachable).toBe(true);
    expect(
      parseContentListParams({ hide: 'other' }, { hideUnreachable: true }).hideUnreachable
    ).toBe(true);
  });
});

describe('parseContentListSearchParams', () => {
  it('reads the same contract from client search params', () => {
    const parsed = parseContentListSearchParams(
      new URLSearchParams('status=publish&type=page&q=%20about%20&page=2&hide=unreachable')
    );

    expect(parsed).toEqual({
      status: 'publish',
      type: 'page',
      query: 'about',
      page: 2,
      hideUnreachable: true,
    });
  });

  it('applies the fallback unreachable filter for a client list', () => {
    expect(
      parseContentListSearchParams(new URLSearchParams(), { hideUnreachable: true }).hideUnreachable
    ).toBe(true);
  });
});

describe('contentListHref', () => {
  it('builds the bare list URL for defaults', () => {
    expect(contentListHref({ status: 'all', type: 'all', query: '', hideUnreachable: false })).toBe(
      '/admin/content'
    );
  });

  it('writes non-default filters in a stable order, trims blank search and encodes special characters', () => {
    expect(
      contentListHref({
        status: 'draft',
        type: 'post',
        query: '  meeting notes  ',
        hideUnreachable: true,
      })
    ).toBe('/admin/content?status=draft&type=post&q=meeting+notes&hide=unreachable');
    expect(
      contentListHref({
        status: 'all',
        type: 'all',
        query: 'charter & "meeting"',
        hideUnreachable: false,
      })
    ).toBe('/admin/content?q=charter+%26+%22meeting%22');
    expect(
      contentListHref({ status: 'all', type: 'all', query: '   ', hideUnreachable: false })
    ).toBe('/admin/content');
  });

  it('includes an explicit page, including the first page', () => {
    expect(
      contentListHref(
        { status: 'all', type: 'all', query: '', hideUnreachable: false },
        { page: 1 }
      )
    ).toBe('/admin/content?page=1');
    expect(
      contentListHref(
        { status: 'draft', type: 'post', query: 'meeting', hideUnreachable: true },
        { page: 3 }
      )
    ).toBe('/admin/content?status=draft&type=post&q=meeting&hide=unreachable&page=3');
  });

  it('normalizes invalid page and filter values instead of emitting them', () => {
    expect(
      contentListHref(
        {
          status: 'bogus' as Parameters<typeof contentListHref>[0]['status'],
          type: 'bogus' as Parameters<typeof contentListHref>[0]['type'],
          query: '',
          hideUnreachable: false,
        },
        { page: 0 }
      )
    ).toBe('/admin/content?page=1');
    expect(
      contentListHref(
        { status: 'all', type: 'all', query: '', hideUnreachable: false },
        { page: Number.NaN }
      )
    ).toBe('/admin/content?page=1');
  });
});
