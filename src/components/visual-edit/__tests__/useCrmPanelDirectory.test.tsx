// @vitest-environment jsdom-same-realm
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CrmHookHarness,
  createCrmHookHarness,
} from '@/components/visual-edit/__tests__/crm-hook-harness';
import {
  type UseCrmPanelDirectoryOptions,
  useCrmPanelDirectory,
} from '@/components/visual-edit/useCrmPanelDirectory';
import type { CRMContact, CRMSegment } from '@/types/unified';

const getCRMContacts = vi.hoisted(() => vi.fn());
const exportCRMContacts = vi.hoisted(() => vi.fn());
const getCRMSegments = vi.hoisted(() => vi.fn());
const getCRMExistingTags = vi.hoisted(() => vi.fn());

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock('sonner', () => ({ toast }));
vi.mock('@/lib/actions/crm', () => ({
  getCRMContacts,
  exportCRMContacts,
  getCRMSegments,
  getCRMExistingTags,
}));

const CONTACT = {
  id: 'c1',
  email: 'test@test.org',
  first_name: 'Test',
  last_name: 'Person',
  do_not_email: false,
  tags: ['test'],
  status: 'supporter',
  phone: null,
  address: null,
  city: null,
  zip_code: null,
  district: 'CA-06',
  notes: null,
  total_donated_cents: 0,
  source: 'manual',
} as unknown as CRMContact;

const SEGMENT = {
  id: 'seg-1',
  name: 'Leads',
  query: 'canvas',
  statuses: ['active_volunteer', 'organizer'],
  districts: ['CA-06'],
  tags: ['choir'],
  consent: 'opted_in',
} as unknown as CRMSegment;

type DirectoryApi = ReturnType<typeof useCrmPanelDirectory>;

describe('useCrmPanelDirectory', () => {
  let harness: CrmHookHarness<DirectoryApi> | null = null;
  let container: HTMLDivElement;
  let api!: DirectoryApi;
  let props: UseCrmPanelDirectoryOptions;
  let clearSelectedContact = vi.fn<() => void>();
  let clickedAnchor: HTMLAnchorElement | null;
  let createObjectURL: ReturnType<typeof vi.fn>;
  let revokeObjectURL: ReturnType<typeof vi.fn>;
  let originalCreateObjectURL: typeof URL.createObjectURL;
  let originalRevokeObjectURL: typeof URL.revokeObjectURL;

  async function flush() {
    if (harness) await harness.flush();
  }

  async function mount(overrides: Partial<UseCrmPanelDirectoryOptions> = {}) {
    clearSelectedContact = vi.fn<() => void>();
    props = { isOpen: true, clearSelectedContact, ...overrides };
    harness = createCrmHookHarness(
      () => {
        api = useCrmPanelDirectory(props);
        return api;
      },
      (hook) => <input ref={hook.searchInputRef} data-testid="search" />
    );
    await harness.mount();
    container = harness.container as HTMLDivElement;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    getCRMContacts.mockResolvedValue({ contacts: [CONTACT], totalCount: 1 });
    exportCRMContacts.mockResolvedValue({
      csv: 'id,email\nc1,test@test.org',
      count: 1,
      matchedCount: 1,
      truncated: false,
    });
    getCRMSegments.mockResolvedValue({ segments: [] });
    getCRMExistingTags.mockResolvedValue({ tags: ['choir'] });
    clickedAnchor = null;
    originalCreateObjectURL = URL.createObjectURL;
    originalRevokeObjectURL = URL.revokeObjectURL;
    createObjectURL = vi.fn(() => 'blob:mock-url');
    revokeObjectURL = vi.fn();
    URL.createObjectURL = createObjectURL as typeof URL.createObjectURL;
    URL.revokeObjectURL = revokeObjectURL as typeof URL.revokeObjectURL;
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      clickedAnchor = document.body.querySelector<HTMLAnchorElement>('a[download]');
    });
  });

  afterEach(() => {
    harness?.unmount();
    harness = null;
    container?.remove();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it('loads contacts with the page size and neutral args, then loads segments and tags when open', async () => {
    getCRMSegments.mockResolvedValue({ segments: [SEGMENT] });
    await mount();

    expect(getCRMContacts).toHaveBeenCalledTimes(1);
    expect(getCRMContacts).toHaveBeenCalledWith({
      query: undefined,
      consent: undefined,
      status: undefined,
      tag: undefined,
      district: undefined,
      page: 1,
      pageSize: 25,
    });
    expect(api.contacts).toEqual([CONTACT]);
    expect(api.totalCount).toBe(1);
    expect(api.loading).toBe(false);
    expect(api.segments).toEqual([SEGMENT]);
    expect(api.availableTags).toEqual(['choir']);
  });

  it('keeps metadata loads closed until the panel opens', async () => {
    await mount({ isOpen: false });
    expect(getCRMContacts).toHaveBeenCalledTimes(1);
    expect(getCRMSegments).not.toHaveBeenCalled();
    expect(getCRMExistingTags).not.toHaveBeenCalled();

    props = { ...props, isOpen: true };
    await harness?.rerender();
    await flush();

    expect(getCRMSegments).toHaveBeenCalledTimes(1);
    expect(getCRMExistingTags).toHaveBeenCalledTimes(1);
  });

  it('reports contact load failures with server and fallback messages while clearing loading', async () => {
    getCRMContacts.mockRejectedValueOnce(new Error('Server unavailable'));
    await mount();
    expect(toast.error).toHaveBeenCalledWith('Server unavailable');
    expect(api.loading).toBe(false);

    getCRMContacts.mockRejectedValueOnce('not an error');
    await act(async () => {
      await api.loadContacts();
    });
    expect(toast.error).toHaveBeenLastCalledWith('Failed to load contacts');
    expect(api.loading).toBe(false);
  });

  it('tracks loading during a pending contact read', async () => {
    await mount();
    let resolvePending!: (value: { contacts: CRMContact[]; totalCount: number }) => void;
    const pending = new Promise<{ contacts: CRMContact[]; totalCount: number }>((resolve) => {
      resolvePending = resolve;
    });
    getCRMContacts.mockReturnValueOnce(pending);

    let loadPromise!: Promise<void>;
    await act(async () => {
      loadPromise = api.loadContacts();
    });
    expect(api.loading).toBe(true);

    await act(async () => {
      resolvePending({ contacts: [CONTACT], totalCount: 5 });
      await loadPromise;
    });
    expect(api.loading).toBe(false);
    expect(api.totalCount).toBe(5);
  });

  it('reports segment failures and ignores tag metadata failures as non-fatal', async () => {
    getCRMSegments.mockRejectedValueOnce(new Error('Segments down'));
    getCRMExistingTags.mockRejectedValueOnce(new Error('Tags down'));
    await mount();

    expect(toast.error).toHaveBeenCalledTimes(1);
    expect(toast.error).toHaveBeenCalledWith('Segments down');
    expect(api.segments).toEqual([]);
    expect(api.availableTags).toEqual([]);

    getCRMSegments.mockRejectedValueOnce('bad');
    await act(async () => {
      await api.loadSegments();
    });
    expect(toast.error).toHaveBeenLastCalledWith('Failed to load segments');
  });

  it('resets to page 1 on every filter handler and builds the matching query args', async () => {
    await mount();

    await act(async () => {
      api.setPage(3);
    });
    await flush();
    expect(api.page).toBe(3);

    getCRMContacts.mockClear();
    await act(async () => {
      api.handleSearchChange('alice');
    });
    await flush();
    expect(api.page).toBe(1);
    expect(getCRMContacts).toHaveBeenLastCalledWith({
      query: 'alice',
      consent: undefined,
      status: undefined,
      tag: undefined,
      district: undefined,
      page: 1,
      pageSize: 25,
    });

    await act(async () => {
      api.setPage(2);
    });
    await flush();
    await act(async () => {
      api.handleConsentChange('opted_out');
    });
    await flush();
    expect(api.page).toBe(1);
    expect(api.consentFilter).toBe('opted_out');

    await act(async () => {
      api.setPage(2);
    });
    await flush();
    await act(async () => {
      api.handleStatusChange('donor');
    });
    await flush();
    expect(api.page).toBe(1);
    expect(api.statusFilter).toBe('donor');

    await act(async () => {
      api.setPage(2);
    });
    await flush();
    await act(async () => {
      api.handleTagChange('choir');
    });
    await flush();
    expect(api.page).toBe(1);
    expect(api.selectedTag).toBe('choir');

    await act(async () => {
      api.setPage(2);
    });
    await flush();
    await act(async () => {
      api.handleDistrictChange(' CA-06 ');
    });
    await flush();
    expect(api.page).toBe(1);
    expect(api.districtFilter).toBe(' CA-06 ');
    expect(api.hasActiveFilters).toBe(true);
    expect(getCRMContacts).toHaveBeenLastCalledWith({
      query: 'alice',
      consent: 'opted_out',
      status: 'donor',
      tag: 'choir',
      district: 'CA-06',
      page: 1,
      pageSize: 25,
    });
  });

  it('keeps the same filter key when only the page changes', async () => {
    await mount();
    const initialKey = api.contactFilterKey;
    await act(async () => {
      api.setPage(3);
    });
    await flush();

    expect(api.page).toBe(3);
    expect(api.contactFilterKey).toBe(initialKey);
    expect(getCRMContacts).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 3, pageSize: 25 })
    );
  });

  it('clears every manual filter and applied segment back to page 1', async () => {
    await mount();
    await act(async () => {
      api.handleSearchChange('alice');
      api.handleConsentChange('opted_in');
      api.handleStatusChange('donor');
      api.handleTagChange('choir');
      api.handleDistrictChange('CA-06');
      api.handleApplySegment(SEGMENT);
    });
    await flush();
    expect(api.appliedSegment).not.toBeNull();

    getCRMContacts.mockClear();
    await act(async () => {
      api.handleResetFilters();
    });
    await flush();

    expect(api.searchQuery).toBe('');
    expect(api.consentFilter).toBe('all');
    expect(api.statusFilter).toBe('all');
    expect(api.selectedTag).toBe('');
    expect(api.districtFilter).toBe('');
    expect(api.appliedSegment).toBeNull();
    expect(api.page).toBe(1);
    expect(api.hasActiveFilters).toBe(false);
    expect(getCRMContacts).toHaveBeenLastCalledWith({
      query: undefined,
      consent: undefined,
      status: undefined,
      tag: undefined,
      district: undefined,
      page: 1,
      pageSize: 25,
    });
  });

  it('applies a segment as a full replacement, clears contact selection, and messages multi-value dimensions', async () => {
    await mount();
    await act(async () => {
      api.handleSearchChange('old');
      api.setPage(4);
      api.setShowSegments(true);
    });
    await flush();
    getCRMContacts.mockClear();

    await act(async () => {
      api.handleApplySegment(SEGMENT);
    });
    await flush();

    expect(api.searchQuery).toBe('canvas');
    expect(api.consentFilter).toBe('opted_in');
    expect(api.statusFilter).toBe('all');
    expect(api.selectedTag).toBe('');
    expect(api.districtFilter).toBe('');
    expect(api.page).toBe(1);
    expect(api.showSegments).toBe(false);
    expect(api.appliedSegment).toEqual({
      id: 'seg-1',
      name: 'Leads',
      statuses: ['active_volunteer', 'organizer'],
      districts: ['CA-06'],
      tags: ['choir'],
    });
    expect(clearSelectedContact).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenCalledWith('Segment "Leads" applied — 2 statuses combined');
    expect(getCRMContacts).toHaveBeenLastCalledWith({
      query: 'canvas',
      consent: 'opted_in',
      statusList: ['active_volunteer', 'organizer'],
      districtList: ['CA-06'],
      tagList: ['choir'],
      page: 1,
      pageSize: 25,
    });

    getCRMContacts.mockClear();
    await act(async () => {
      api.handleClearSegment();
    });
    await flush();

    expect(api.appliedSegment).toBeNull();
    expect(api.page).toBe(1);
    expect(api.hasActiveFilters).toBe(true);
    expect(getCRMContacts).toHaveBeenLastCalledWith({
      query: 'canvas',
      consent: 'opted_in',
      status: undefined,
      tag: undefined,
      district: undefined,
      page: 1,
      pageSize: 25,
    });
  });

  it('focuses search on / when open and ignores inputs and textareas', async () => {
    await mount();
    const input = container.querySelector<HTMLInputElement>('input');
    expect(input).not.toBeNull();
    expect(api.searchInputRef.current).toBe(input);
    expect(document.activeElement).not.toBe(input);

    const slash = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      window.dispatchEvent(slash);
    });
    expect(slash.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(input);

    const fromInput = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      window.dispatchEvent(fromInput);
    });
    expect(fromInput.defaultPrevented).toBe(false);

    const textarea = document.createElement('textarea');
    document.body.appendChild(textarea);
    textarea.focus();
    const fromTextarea = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      window.dispatchEvent(fromTextarea);
    });
    expect(fromTextarea.defaultPrevented).toBe(false);
    textarea.remove();
  });

  it('does not listen for the focus shortcut while closed and removes the listener when closed', async () => {
    await mount({ isOpen: false });
    const input = container.querySelector<HTMLInputElement>('input');
    const closedSlash = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      window.dispatchEvent(closedSlash);
    });
    expect(closedSlash.defaultPrevented).toBe(false);
    expect(document.activeElement).not.toBe(input);

    props = { ...props, isOpen: true };
    await harness?.rerender();
    await flush();
    props = { ...props, isOpen: false };
    await harness?.rerender();
    await flush();
    input?.blur();
    const afterClose = new KeyboardEvent('keydown', {
      key: '/',
      bubbles: true,
      cancelable: true,
    });
    await act(async () => {
      window.dispatchEvent(afterClose);
    });
    expect(afterClose.defaultPrevented).toBe(false);
  });

  it('refuses CSV export when there is nothing to export', async () => {
    getCRMContacts.mockResolvedValue({ contacts: [], totalCount: 0 });
    await mount();

    await act(async () => {
      await api.handleExportCSV();
    });

    expect(exportCRMContacts).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('No constituents to export');
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(api.isExporting).toBe(false);
  });

  it('reports export error responses without creating a download', async () => {
    await mount();

    exportCRMContacts.mockResolvedValueOnce({ error: 'CSV down' });
    await act(async () => {
      await api.handleExportCSV();
    });
    expect(toast.error).toHaveBeenCalledWith('CSV down');

    exportCRMContacts.mockResolvedValueOnce({ csv: '' });
    await act(async () => {
      await api.handleExportCSV();
    });
    expect(toast.error).toHaveBeenLastCalledWith('Failed to export CSV');

    expect(createObjectURL).not.toHaveBeenCalled();
    expect(clickedAnchor).toBeNull();
    expect(api.isExporting).toBe(false);
  });

  it('downloads CSV using the current query args and reports success plus warnings', async () => {
    await mount();
    await act(async () => {
      api.handleConsentChange('opted_out');
    });
    await flush();
    exportCRMContacts.mockClear();
    exportCRMContacts.mockResolvedValueOnce({
      csv: 'id,email\nc1,test@test.org',
      count: 1,
      matchedCount: 1,
      truncated: false,
      warning: 'Audit failed',
    });

    await act(async () => {
      await api.handleExportCSV();
    });

    expect(exportCRMContacts).toHaveBeenCalledWith({
      query: undefined,
      consent: 'opted_out',
      status: undefined,
      tag: undefined,
      district: undefined,
    });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(createObjectURL.mock.calls[0]?.[0]).toBeInstanceOf(Blob);
    expect(clickedAnchor).not.toBeNull();
    expect(clickedAnchor?.getAttribute('href')).toBe('blob:mock-url');
    expect(clickedAnchor?.download).toMatch(
      /^indivisible-crm-constituents-\d{4}-\d{2}-\d{2}\.csv$/
    );
    expect(document.body.contains(clickedAnchor)).toBe(false);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    expect(toast.success).toHaveBeenCalledWith('Exported 1 constituents to CSV');
    expect(toast.warning).toHaveBeenCalledWith('Audit failed');
    expect(api.isExporting).toBe(false);
  });

  it('reports a truncated CSV export with the matched count', async () => {
    await mount();
    exportCRMContacts.mockResolvedValueOnce({
      csv: 'id,email\nc1,test@test.org',
      count: 10,
      matchedCount: 25,
      truncated: true,
    });

    await act(async () => {
      await api.handleExportCSV();
    });

    expect(toast.info).toHaveBeenCalledWith('Exported 10 of 25 constituents (file capped)');
    expect(toast.success).not.toHaveBeenCalled();
    expect(clickedAnchor).not.toBeNull();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
    expect(api.isExporting).toBe(false);
  });

  it('reports thrown export failures with error and fallback messages', async () => {
    await mount();

    exportCRMContacts.mockRejectedValueOnce(new Error('Network error'));
    await act(async () => {
      await api.handleExportCSV();
    });
    expect(toast.error).toHaveBeenCalledWith('Network error');
    expect(api.isExporting).toBe(false);

    exportCRMContacts.mockRejectedValueOnce('bad');
    await act(async () => {
      await api.handleExportCSV();
    });
    expect(toast.error).toHaveBeenLastCalledWith('Export failed');
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(clickedAnchor).toBeNull();
    expect(api.isExporting).toBe(false);
  });
});
