// @vitest-environment jsdom-same-realm
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CrmHookHarness,
  createCrmHookHarness,
} from '@/components/visual-edit/__tests__/crm-hook-harness';
import {
  type UseCrmPanelBulkOptions,
  useCrmPanelBulk,
} from '@/components/visual-edit/useCrmPanelBulk';
import type { CRMContact } from '@/types/unified';

const bulkDeleteCRMContacts = vi.hoisted(() => vi.fn());
const bulkUpdateCRMContacts = vi.hoisted(() => vi.fn());
const previewBulkCRMContactUpdate = vi.hoisted(() => vi.fn());

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock('sonner', () => ({ toast }));
vi.mock('@/lib/actions/crm', () => ({
  bulkDeleteCRMContacts,
  bulkUpdateCRMContacts,
  previewBulkCRMContactUpdate,
}));

const CONTACT = {
  id: 'c1',
  email: 'test@test.org',
  first_name: 'Test',
  last_name: 'Person',
} as unknown as CRMContact;

type BulkApi = ReturnType<typeof useCrmPanelBulk>;

describe('useCrmPanelBulk', () => {
  let harness: CrmHookHarness<BulkApi> | null = null;
  let api!: BulkApi;
  let props: UseCrmPanelBulkOptions;
  let clearSelectedContact = vi.fn<() => void>();
  let loadContacts = vi.fn<() => void>();
  let loadTags = vi.fn<() => void>();

  async function flush() {
    if (harness) await harness.flush();
  }

  async function mount(overrides: Partial<UseCrmPanelBulkOptions> = {}) {
    clearSelectedContact = vi.fn<() => void>();
    loadContacts = vi.fn<() => void>();
    loadTags = vi.fn<() => void>();
    props = {
      selectedContact: CONTACT,
      clearSelectedContact,
      loadContacts,
      loadTags,
      contactFilterKey: 'filter-a',
      ...overrides,
    };
    harness = createCrmHookHarness(() => {
      api = useCrmPanelBulk(props);
      return api;
    });
    await harness.mount();
  }

  async function rerender() {
    await harness?.rerender();
  }

  function select(ids: string[]) {
    act(() => {
      api.setSelectedContactIds(new Set(ids));
    });
  }

  async function beginPreflight(begin: () => void) {
    await act(async () => {
      begin();
    });
    await flush();
  }

  async function confirmPreflight() {
    await act(async () => {
      api.confirmBulkPreflight();
    });
    await flush();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    bulkUpdateCRMContacts.mockResolvedValue({ success: true, updatedCount: 1 });
    bulkDeleteCRMContacts.mockResolvedValue({ success: true, deletedCount: 1 });
    previewBulkCRMContactUpdate.mockImplementation(
      async (input: {
        contactIds: string[];
        status?: string;
        consent?: string;
        district?: string;
        addTag?: string;
      }) => ({
        success: true,
        preview: {
          field: input.addTag
            ? 'tags'
            : input.district
              ? 'district'
              : input.consent
                ? 'consent'
                : 'status',
          selectedCount: input.contactIds.length,
          foundCount: input.contactIds.length,
          changedCount: input.contactIds.length,
          unchangedCount: 0,
          plannedValue: input.addTag ?? input.district ?? input.consent ?? input.status ?? '',
          distribution: [],
        },
      })
    );
  });

  afterEach(() => {
    harness?.unmount();
    harness = null;
    vi.restoreAllMocks();
  });

  it('clears the selection when the filter key changes but keeps it for the same key', async () => {
    await mount();
    select(['c1', 'c2']);
    expect(Array.from(api.selectedContactIds)).toEqual(['c1', 'c2']);

    props = { ...props, contactFilterKey: 'filter-a' };
    await rerender();
    expect(Array.from(api.selectedContactIds)).toEqual(['c1', 'c2']);

    props = { ...props, contactFilterKey: 'filter-b' };
    await rerender();
    expect(api.selectedContactIds.size).toBe(0);
  });

  it('guards empty selections and empty bulk tag or district inputs before preflight', async () => {
    await mount();
    await beginPreflight(() => api.beginBulkStatus('donor'));
    expect(previewBulkCRMContactUpdate).not.toHaveBeenCalled();
    expect(api.bulkPreflight.plan).toBeNull();

    select(['c1']);
    await act(async () => {
      api.setBulkTagInput('   ');
    });
    await beginPreflight(() => api.beginBulkTag());
    expect(previewBulkCRMContactUpdate).not.toHaveBeenCalled();
    expect(api.bulkPreflight.plan).toBeNull();

    await act(async () => {
      api.setBulkDistrictInput('   ');
    });
    await beginPreflight(() => api.beginBulkDistrict());
    expect(previewBulkCRMContactUpdate).not.toHaveBeenCalled();
    expect(api.bulkPreflight.plan).toBeNull();
  });

  it('begins and confirms a status update with a deferred pending state', async () => {
    await mount();
    select(['c1', 'c2']);
    let resolveWrite!: (value: { success: boolean; updatedCount: number }) => void;
    bulkUpdateCRMContacts.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveWrite = resolve;
      })
    );

    await beginPreflight(() => api.beginBulkStatus('organizer'));
    expect(previewBulkCRMContactUpdate).toHaveBeenCalledWith({
      contactIds: ['c1', 'c2'],
      status: 'organizer',
    });
    expect(api.bulkPreflight.plan).toEqual({
      contactIds: ['c1', 'c2'],
      field: 'status',
      value: 'organizer',
    });
    expect(api.bulkPreflight.preview).not.toBeNull();
    expect(api.bulkPreflight.loading).toBe(false);

    await act(async () => {
      api.confirmBulkPreflight();
    });
    expect(api.bulkPreflight.plan).toBeNull();
    expect(api.isBulkUpdating).toBe(true);
    expect(bulkUpdateCRMContacts).toHaveBeenCalledWith({
      contactIds: ['c1', 'c2'],
      status: 'organizer',
    });

    await act(async () => {
      resolveWrite({ success: true, updatedCount: 2 });
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(api.isBulkUpdating).toBe(false);
    expect(api.selectedContactIds.size).toBe(0);
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(loadTags).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Updated status for 2 constituents');
  });

  it('begins and confirms a consent update', async () => {
    await mount();
    select(['c1', 'c2']);
    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: true, updatedCount: 2 });

    await beginPreflight(() => api.beginBulkConsent('opted_out'));
    expect(previewBulkCRMContactUpdate).toHaveBeenCalledWith({
      contactIds: ['c1', 'c2'],
      consent: 'opted_out',
    });
    await confirmPreflight();

    expect(bulkUpdateCRMContacts).toHaveBeenCalledWith({
      contactIds: ['c1', 'c2'],
      consent: 'opted_out',
    });
    expect(api.selectedContactIds.size).toBe(0);
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(loadTags).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Updated consent for 2 constituents');
  });

  it('trims and lowercases a bulk tag before preflight and clears input and selection on success', async () => {
    await mount();
    select(['c1', 'c2']);
    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: true, updatedCount: 2 });
    await act(async () => {
      api.setBulkTagInput('  VOLUNTEER ');
    });

    await beginPreflight(() => api.beginBulkTag());
    expect(previewBulkCRMContactUpdate).toHaveBeenCalledWith({
      contactIds: ['c1', 'c2'],
      addTag: 'volunteer',
    });
    expect(api.bulkPreflight.plan).toEqual({
      contactIds: ['c1', 'c2'],
      field: 'tags',
      value: 'volunteer',
    });
    await confirmPreflight();

    expect(bulkUpdateCRMContacts).toHaveBeenCalledWith({
      contactIds: ['c1', 'c2'],
      addTags: ['volunteer'],
    });
    expect(api.bulkTagInput).toBe('');
    expect(api.selectedContactIds.size).toBe(0);
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(loadTags).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Added tag #volunteer to 2 constituents');
  });

  it('trims and uppercases a bulk district before preflight and clears input and selection on success', async () => {
    await mount();
    select(['c1', 'c2']);
    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: true, updatedCount: 2 });
    await act(async () => {
      api.setBulkDistrictInput('  ca-06 ');
    });

    await beginPreflight(() => api.beginBulkDistrict());
    expect(previewBulkCRMContactUpdate).toHaveBeenCalledWith({
      contactIds: ['c1', 'c2'],
      district: 'CA-06',
    });
    await confirmPreflight();

    expect(bulkUpdateCRMContacts).toHaveBeenCalledWith({
      contactIds: ['c1', 'c2'],
      district: 'CA-06',
    });
    expect(api.bulkDistrictInput).toBe('');
    expect(api.selectedContactIds.size).toBe(0);
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(loadTags).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Assigned district CA-06 to 2 constituents');
  });

  it('closes and cancels preflight without writing and ignores confirmation without a plan', async () => {
    await mount();
    select(['c1']);
    await beginPreflight(() => api.beginBulkStatus('donor'));
    expect(api.bulkPreflight.plan).not.toBeNull();

    await act(async () => {
      api.bulkPreflight.close();
    });
    expect(api.bulkPreflight.plan).toBeNull();
    expect(api.bulkPreflight.preview).toBeNull();
    expect(api.bulkPreflight.error).toBeNull();
    expect(api.bulkPreflight.loading).toBe(false);

    await confirmPreflight();
    expect(bulkUpdateCRMContacts).not.toHaveBeenCalled();
  });

  it('reports preflight errors and clears them on close', async () => {
    previewBulkCRMContactUpdate.mockResolvedValueOnce({
      success: false,
      error: 'Preview failed',
    });
    await mount();
    select(['c1']);
    await beginPreflight(() => api.beginBulkStatus('donor'));

    expect(api.bulkPreflight.plan).not.toBeNull();
    expect(api.bulkPreflight.preview).toBeNull();
    expect(api.bulkPreflight.error).toBe('Preview failed');
    expect(api.bulkPreflight.loading).toBe(false);

    await act(async () => {
      api.bulkPreflight.close();
    });
    expect(api.bulkPreflight.error).toBeNull();
    expect(api.bulkPreflight.plan).toBeNull();
  });

  it('uses fallback copy when bulk write results omit updated counts', async () => {
    await mount();
    select(['c1', 'c2']);

    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: true });
    await beginPreflight(() => api.beginBulkStatus('donor'));
    await confirmPreflight();
    expect(toast.success).toHaveBeenLastCalledWith('Updated the selected constituents');

    select(['c1', 'c2']);
    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: true });
    await beginPreflight(() => api.beginBulkConsent('unasked'));
    await confirmPreflight();
    expect(toast.success).toHaveBeenLastCalledWith('Updated consent for the selected constituents');

    select(['c1', 'c2']);
    await act(async () => {
      api.setBulkTagInput('choir');
    });
    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: true });
    await beginPreflight(() => api.beginBulkTag());
    await confirmPreflight();
    expect(toast.success).toHaveBeenLastCalledWith('Added tag #choir to the selected constituents');

    select(['c1', 'c2']);
    await act(async () => {
      api.setBulkDistrictInput('CA-03');
    });
    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: true });
    await beginPreflight(() => api.beginBulkDistrict());
    await confirmPreflight();
    expect(toast.success).toHaveBeenLastCalledWith(
      'Assigned district CA-03 to the selected constituents'
    );
  });

  it('preserves selection and reports server or thrown errors from bulk updates', async () => {
    await mount();
    select(['c1', 'c2']);

    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: false, error: 'Bulk denied' });
    await beginPreflight(() => api.beginBulkStatus('donor'));
    await confirmPreflight();
    expect(toast.error).toHaveBeenCalledWith('Bulk denied');
    expect(Array.from(api.selectedContactIds)).toEqual(['c1', 'c2']);
    expect(loadContacts).not.toHaveBeenCalled();
    expect(api.isBulkUpdating).toBe(false);

    bulkUpdateCRMContacts.mockRejectedValueOnce('bad');
    await beginPreflight(() => api.beginBulkConsent('opted_out'));
    await confirmPreflight();
    expect(toast.error).toHaveBeenLastCalledWith('Failed to update consent');
    expect(Array.from(api.selectedContactIds)).toEqual(['c1', 'c2']);
    expect(loadContacts).not.toHaveBeenCalled();
    expect(api.isBulkUpdating).toBe(false);

    bulkUpdateCRMContacts.mockRejectedValueOnce('bad');
    await beginPreflight(() => api.beginBulkStatus('donor'));
    await confirmPreflight();
    expect(toast.error).toHaveBeenLastCalledWith('Failed to update status');
    expect(Array.from(api.selectedContactIds)).toEqual(['c1', 'c2']);
    expect(api.isBulkUpdating).toBe(false);

    await act(async () => {
      api.setBulkTagInput('choir');
    });
    bulkUpdateCRMContacts.mockRejectedValueOnce('bad');
    await beginPreflight(() => api.beginBulkTag());
    await confirmPreflight();
    expect(toast.error).toHaveBeenLastCalledWith('Failed to add tag');
    expect(Array.from(api.selectedContactIds)).toEqual(['c1', 'c2']);
    expect(api.bulkTagInput).toBe('choir');
    expect(api.isBulkUpdating).toBe(false);

    await act(async () => {
      api.setBulkDistrictInput('CA-03');
    });
    bulkUpdateCRMContacts.mockRejectedValueOnce('bad');
    await beginPreflight(() => api.beginBulkDistrict());
    await confirmPreflight();
    expect(toast.error).toHaveBeenLastCalledWith('Failed to assign district');
    expect(Array.from(api.selectedContactIds)).toEqual(['c1', 'c2']);
    expect(api.bulkDistrictInput).toBe('CA-03');
    expect(api.isBulkUpdating).toBe(false);
  });

  it('deletes selected constituents, clears matching selected contact, and refreshes directory', async () => {
    await mount();
    select(['c1', 'c2']);
    bulkDeleteCRMContacts.mockResolvedValueOnce({ success: true, deletedCount: 2 });

    await act(async () => {
      await api.handleBulkDelete();
    });

    expect(bulkDeleteCRMContacts).toHaveBeenCalledWith(['c1', 'c2']);
    expect(clearSelectedContact).toHaveBeenCalledTimes(1);
    expect(api.selectedContactIds.size).toBe(0);
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(loadTags).toHaveBeenCalledTimes(1);
    expect(api.isBulkUpdating).toBe(false);
    expect(toast.success).toHaveBeenCalledWith('Deleted 2 constituents');
  });

  it('keeps the selected contact when it is outside the deleted set and uses fallback delete copy', async () => {
    await mount({ selectedContact: { ...CONTACT, id: 'c9' } as CRMContact });
    select(['c1', 'c2']);
    bulkDeleteCRMContacts.mockResolvedValueOnce({ success: true });

    await act(async () => {
      await api.handleBulkDelete();
    });

    expect(clearSelectedContact).not.toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith('Deleted the selected constituents');
    expect(api.selectedContactIds.size).toBe(0);
  });

  it('guards bulk delete on an empty selection and reports delete failures', async () => {
    await mount();
    await act(async () => {
      await api.handleBulkDelete();
    });
    expect(bulkDeleteCRMContacts).not.toHaveBeenCalled();

    select(['c1']);
    bulkDeleteCRMContacts.mockResolvedValueOnce({ success: false, error: 'Delete denied' });
    await act(async () => {
      await api.handleBulkDelete();
    });
    expect(toast.error).toHaveBeenCalledWith('Delete denied');
    expect(Array.from(api.selectedContactIds)).toEqual(['c1']);
    expect(clearSelectedContact).not.toHaveBeenCalled();
    expect(loadContacts).not.toHaveBeenCalled();
    expect(loadTags).not.toHaveBeenCalled();
    expect(api.isBulkUpdating).toBe(false);

    bulkDeleteCRMContacts.mockRejectedValueOnce(new Error('Offline'));
    await act(async () => {
      await api.handleBulkDelete();
    });
    expect(toast.error).toHaveBeenCalledWith('Offline');
    expect(Array.from(api.selectedContactIds)).toEqual(['c1']);
    expect(api.isBulkUpdating).toBe(false);

    bulkDeleteCRMContacts.mockRejectedValueOnce('bad');
    await act(async () => {
      await api.handleBulkDelete();
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to delete constituents');
    expect(Array.from(api.selectedContactIds)).toEqual(['c1']);
    expect(clearSelectedContact).not.toHaveBeenCalled();
    expect(api.isBulkUpdating).toBe(false);
  });
});
