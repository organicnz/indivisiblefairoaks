// @vitest-environment jsdom-same-realm
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CRMPanel } from '@/components/visual-edit/CRMPanel';
import {
  CRM_CONTACT_BULK_CONSENT_OPTIONS,
  CRM_CONTACT_BULK_STATUS_OPTIONS,
} from '@/lib/crm-contact-options';

const AUDIT_WARNING = 'The bulk change succeeded, but its audit record was lost.';

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  message: vi.fn(),
}));

vi.mock('sonner', () => ({ toast }));

const DEFAULT_CONTACT = {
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
};

const SECOND_PAGE_CONTACT = {
  ...DEFAULT_CONTACT,
  id: 'c2',
  email: 'second@test.org',
  first_name: 'Second',
};

const getCRMContacts = vi.hoisted(() => vi.fn());

const exportCRMContacts = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    csv: 'id,email\nc1,test@test.org',
    count: 1,
    matchedCount: 1,
    truncated: false,
  })
);

const saveCRMContact = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    success: true,
    contact: {
      id: 'c1',
      email: 'test@test.org',
      first_name: 'Test',
      last_name: 'Person',
      do_not_email: false,
      tags: ['test', 'volunteer'],
      status: 'active_volunteer',
      notes: null,
      activities: [],
      updated_at: '2026-10-12T00:00:00Z',
    },
  })
);

const bulkUpdateCRMContacts = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    success: true,
    updatedCount: 1,
  })
);

const bulkDeleteCRMContacts = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    success: true,
    deletedCount: 1,
  })
);

const previewBulkCRMContactUpdate = vi.hoisted(() =>
  vi.fn(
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
        foundCount: 1,
        changedCount: 1,
        unchangedCount: 0,
        plannedValue: input.addTag ?? input.district ?? input.consent ?? input.status ?? '',
        distribution: [{ value: 'supporter', count: 1 }],
      },
    })
  )
);

const getCRMExistingTags = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    tags: ['test', 'volunteer', 'donor'],
    truncated: false,
    scanned: 3,
  })
);

const getCRMContactDetail = vi.hoisted(() =>
  vi.fn().mockResolvedValue({
    contact: {
      id: 'c1',
      email: 'test@test.org',
      first_name: 'Test',
      last_name: 'Person',
      do_not_email: false,
      tags: ['test'],
      status: 'supporter',
      notes: null,
      district: 'CA-06',
      activities: [],
    },
    activities: [
      { id: 'a1', type: 'note', title: 'Note 1', description: 'Body', created_at: '2026-01-01' },
      {
        id: 'a2',
        type: 'email_sent',
        title: 'Broadcast Sent',
        description: 'Hello',
        created_at: '2026-01-02',
      },
    ],
  })
);

const setCRMEmailConsent = vi.hoisted(() => vi.fn().mockResolvedValue({ success: true }));
const deleteCRMContact = vi.hoisted(() => vi.fn().mockResolvedValue({ success: true }));
const addCRMNote = vi.hoisted(() => vi.fn().mockResolvedValue({ success: true }));
const updateCRMNote = vi.hoisted(() => vi.fn().mockResolvedValue({ success: true }));

vi.mock('@/lib/actions/crm', () => ({
  getCRMContacts,
  exportCRMContacts,
  saveCRMContact,
  bulkUpdateCRMContacts,
  bulkDeleteCRMContacts,
  previewBulkCRMContactUpdate,
  getCRMExistingTags,
  getCRMContactDetail,
  getCRMSegments: vi.fn().mockResolvedValue({
    segments: [
      {
        id: 's1',
        name: 'Volunteers',
        query: 'volunteer',
        statuses: ['supporter'],
        districts: [],
        tags: ['volunteer'],
        consent: 'opted_in',
      },
      {
        id: 's2',
        name: 'Multi-status',
        query: '',
        statuses: ['donor', 'choir'],
        districts: [],
        tags: [],
        consent: null,
      },
    ],
    truncated: false,
  }),
  getCRMTasksForContact: vi.fn().mockResolvedValue([
    { id: 't1', title: 'Call voter', status: 'open', due_at: null },
    { id: 't2', title: 'Sent sticker', status: 'done', due_at: null },
  ]),
  setCRMEmailConsent,
  deleteCRMContact,
  addCRMNote,
  updateCRMNote,
  deleteCRMNote: vi.fn().mockResolvedValue({ success: true }),
  setCRMTaskStatus: vi.fn().mockResolvedValue({ success: true }),
  deleteCRMTask: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => '/',
}));

vi.mock('@/lib/crm-filters', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/crm-filters')>();
  return {
    splitActiveValues: (s: string) =>
      !s || s === 'all'
        ? []
        : s
            .split(',')
            .map((t) => t.trim())
            .filter(Boolean),
    // The real mapping: the panel tests pin the wiring (segment → action
    // args), while crm-filters.test.ts pins the mapping itself.
    filtersFromSegment: actual.filtersFromSegment,
  };
});

vi.mock('@/lib/actions/civic', () => ({
  getCivicEventsAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getCivicNewslettersAdmin: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getCoalitionLinksAdmin: vi.fn().mockResolvedValue({
    success: true,
    data: [
      {
        id: 'link-1',
        slug: 'indivisible-national',
        name: 'Indivisible National',
        url: 'https://indivisible.org',
        category: 'Coalition',
        description: 'National Indivisible guide and resources.',
        is_published: true,
        sort_order: 1,
        created_at: '2026-01-01T00:00:00Z',
        updated_at: '2026-01-01T00:00:00Z',
      },
    ],
  }),
  deleteCivicEvent: vi.fn().mockResolvedValue({ success: true }),
  deleteCivicNewsletter: vi.fn().mockResolvedValue({ success: true }),
  deleteCoalitionLink: vi.fn().mockResolvedValue({ success: true }),
  saveCivicEvent: vi.fn().mockResolvedValue({ success: true }),
  saveCivicNewsletter: vi.fn().mockResolvedValue({ success: true }),
  saveCoalitionLink: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/components/admin/ConfirmAction', () => ({
  ConfirmAction: ({ label, onConfirm, children }: any) => (
    <button
      type="button"
      data-testid="confirm-trigger"
      data-label={label}
      onClick={() => onConfirm()}
    >
      {children || label}
    </button>
  ),
}));

describe('CRMPanel', () => {
  let container: HTMLDivElement;
  let root: Root;
  beforeEach(async () => {
    vi.clearAllMocks();
    getCRMContacts.mockReset();
    // Just over one page, so the pagination controls are present without a
    // test having to force a filter reload first.
    getCRMContacts.mockResolvedValue({
      contacts: [DEFAULT_CONTACT],
      totalCount: 30,
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    globalThis.URL.createObjectURL = vi.fn().mockReturnValue('blob:mock-url');
    globalThis.URL.revokeObjectURL = vi.fn();
    await act(async () => {
      root = createRoot(container);
      root.render(<CRMPanel isOpen onClose={() => {}} />);
    });
    // The panel is a Radix Dialog: it portals to document.body, not into the
    // render container — so every query below reads document.body, the way
    // VisualEditOverlay.test.tsx already does for its own dialog.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
  });

  const selectAllConstituents = async () => {
    const selectAllCheckbox = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Select all constituents on page"]'
    );
    expect(selectAllCheckbox).not.toBeNull();
    await act(async () => {
      selectAllCheckbox?.click();
    });
    expect(document.body.textContent).toContain('Bulk Actions (1)');
  };

  const selectTestPerson = async () => {
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
  };

  const setFieldValue = async (field: HTMLInputElement | HTMLTextAreaElement, value: string) => {
    await act(async () => {
      const prototype =
        field instanceof HTMLTextAreaElement
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
      setter?.call(field, value);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  const confirmBulkPreflight = async () => {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const applyButton = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((button) => button.textContent?.trim().startsWith('Apply change'));
    expect(applyButton).not.toBeUndefined();
    await act(async () => {
      applyButton?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
  };

  const changeFilterValue = async (selector: string, value: string) => {
    const control = document.body.querySelector<HTMLInputElement | HTMLSelectElement>(selector);
    expect(control).not.toBeNull();
    await act(async () => {
      if (control) {
        const prototype =
          control instanceof HTMLSelectElement
            ? HTMLSelectElement.prototype
            : HTMLInputElement.prototype;
        const setValue = Object.getOwnPropertyDescriptor(prototype, 'value')?.set;
        setValue?.call(control, value);
        control.dispatchEvent(
          new Event(control instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })
        );
      }
      await new Promise((r) => setTimeout(r, 50));
    });
  };

  const findButtonByText = (text: string) =>
    Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === text
    );

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.removeChild(container);
    document.body.innerHTML = '';
  });

  it('renders notes timeline from crm_activities', async () => {
    // Select the constituent so its 360 loads — notes render for the
    // selected contact, never for an empty directory.
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.body.textContent).toContain('Note');
  });

  it('provides a link to /admin/crm/segments', async () => {
    // The link lives in the segments view — open it the way an operator does.
    const segmentsBtn = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.trim() === 'Segments');
    expect(segmentsBtn).not.toBeUndefined();
    await act(async () => {
      segmentsBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const link = document.body.querySelector('a[href="/admin/crm/segments"]');
    expect(link).not.toBeNull();
    expect(link?.getAttribute('target')).toBe('_blank');
  });

  it('provides email and broadcast compose quick actions on constituent 360', async () => {
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const mailtoLink = document.body.querySelector('a[href="mailto:test@test.org"]');
    expect(mailtoLink).not.toBeNull();

    const broadcastLink = document.body.querySelector(
      'a[href="/admin/crm/broadcasts?recipient=test%40test.org"]'
    );
    expect(broadcastLink).not.toBeNull();
  });

  it('exports constituents to CSV when clicking the export button', async () => {
    const exportBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.getAttribute('aria-label') === 'Export CSV' || b.textContent?.includes('Export')
    );
    expect(exportBtn).not.toBeUndefined();
    await act(async () => {
      exportBtn?.click();
    });
    expect(exportCRMContacts).toHaveBeenCalledTimes(1);
  });

  it('shows the audit warning when an export succeeds but its audit row was lost', async () => {
    exportCRMContacts.mockResolvedValueOnce({
      csv: 'id,email\nc1,test@test.org',
      count: 1,
      matchedCount: 1,
      truncated: false,
      warning: AUDIT_WARNING,
    });
    const exportBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.getAttribute('aria-label') === 'Export CSV' || b.textContent?.includes('Export')
    );
    expect(exportBtn).not.toBeUndefined();
    await act(async () => {
      exportBtn?.click();
    });
    expect(toast.warning).toHaveBeenCalledWith(AUDIT_WARNING);
  });

  it('filters constituents by status dropdown', async () => {
    const statusSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by constituent status"]'
    );
    expect(statusSelect).not.toBeNull();
    await act(async () => {
      if (statusSelect) {
        statusSelect.value = 'donor';
        statusSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    expect(getCRMContacts).toHaveBeenCalledWith(expect.objectContaining({ status: 'donor' }));
  });

  it('updates constituent status directly from the detail view', async () => {
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const statusDropdown = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Update constituent status"]'
    );
    expect(statusDropdown).not.toBeNull();
    await act(async () => {
      if (statusDropdown) {
        statusDropdown.value = 'active_volunteer';
        statusDropdown.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    expect(saveCRMContact).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'c1', status: 'active_volunteer' })
    );
  });

  it('adds and removes tags directly from the constituent card', async () => {
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // Remove existing tag 'test'
    const removeBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove tag test"]'
    );
    expect(removeBtn).not.toBeNull();
    await act(async () => {
      removeBtn?.click();
    });
    expect(saveCRMContact).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1', tags: [] }));
  });

  it('treats a legacy mixed-case tag as already assigned when adding', async () => {
    // Rows written before the normalization fix still hold `Choir`. The server
    // lowercases the whole array on save, so adding `choir` must report
    // already-assigned and never write — otherwise the save stores a duplicate
    // it immediately merges away.
    getCRMContacts.mockResolvedValueOnce({
      contacts: [
        {
          id: 'c1',
          email: 'test@test.org',
          first_name: 'Test',
          last_name: 'Person',
          do_not_email: false,
          tags: ['Choir'],
          status: 'supporter',
          phone: null,
          address: null,
          city: null,
          zip_code: null,
          district: 'CA-06',
          notes: null,
          total_donated_cents: 0,
          source: 'manual',
        },
      ],
      totalCount: 1,
    });
    const statusSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by constituent status"]'
    );
    await act(async () => {
      if (statusSelect) {
        statusSelect.value = 'donor';
        statusSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
      await new Promise((r) => setTimeout(r, 50));
    });

    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    const addTagBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Add Tag'
    );
    expect(addTagBtn).not.toBeUndefined();
    await act(async () => {
      addTagBtn?.click();
    });
    const tagInput = document.body.querySelector<HTMLInputElement>('input[placeholder^="New tag"]');
    expect(tagInput).not.toBeNull();
    await act(async () => {
      if (tagInput) {
        const setter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value'
        )?.set;
        setter?.call(tagInput, 'choir');
        tagInput.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });
    const submitBtn = document.body.querySelector<HTMLButtonElement>('button[title="Add tag"]');
    expect(submitBtn).not.toBeNull();
    await act(async () => {
      submitBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(saveCRMContact).not.toHaveBeenCalled();
  });

  it('removes every spelling of a tag when chips differ only by case', async () => {
    // A contact carrying both `Choir` and `choir` shows two chips. Removing
    // one must clear both: the server normalizes on save, so leaving the other
    // spelling behind resurrects the chip on the next read.
    getCRMContacts.mockResolvedValueOnce({
      contacts: [
        {
          id: 'c1',
          email: 'test@test.org',
          first_name: 'Test',
          last_name: 'Person',
          do_not_email: false,
          tags: ['Choir', 'choir'],
          status: 'supporter',
          phone: null,
          address: null,
          city: null,
          zip_code: null,
          district: 'CA-06',
          notes: null,
          total_donated_cents: 0,
          source: 'manual',
        },
      ],
      totalCount: 1,
    });
    const statusSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by constituent status"]'
    );
    await act(async () => {
      if (statusSelect) {
        statusSelect.value = 'donor';
        statusSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
      await new Promise((r) => setTimeout(r, 50));
    });

    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    const removeBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove tag Choir"]'
    );
    expect(removeBtn).not.toBeNull();
    await act(async () => {
      removeBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(saveCRMContact).toHaveBeenCalledWith(expect.objectContaining({ id: 'c1', tags: [] }));
  });

  it('opens add constituent modal when clicking Add button', async () => {
    const addBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim().includes('Add') ?? false
    );
    expect(addBtn).not.toBeUndefined();
    await act(async () => {
      addBtn?.click();
    });
    const dialog = document.body.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
  });

  it('filters constituents when clicking a segment', async () => {
    const segmentsBtn = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.trim() === 'Segments');
    expect(segmentsBtn).not.toBeUndefined();
    await act(async () => {
      segmentsBtn?.click();
    });

    const segmentCard = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.includes('Volunteers') ?? false);
    expect(segmentCard).not.toBeUndefined();
    await act(async () => {
      segmentCard?.click();
    });

    expect(getCRMContacts).toHaveBeenCalledWith(expect.objectContaining({ query: 'volunteer' }));
  });

  it('applies a segment as a full filter replacement, not just its text query', async () => {
    // The old handler set only the text query, so a segment saved with chips
    // silently became a text search. Every dimension must reach the read.
    const segmentsBtn = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.trim() === 'Segments');
    await act(async () => {
      segmentsBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    const segmentCard = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.includes('Volunteers') ?? false);
    expect(segmentCard).not.toBeUndefined();
    await act(async () => {
      segmentCard?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(getCRMContacts).toHaveBeenCalledWith(
      expect.objectContaining({
        query: 'volunteer',
        consent: 'opted_in',
        statusList: ['supporter'],
        districtList: [],
        tagList: ['volunteer'],
      })
    );
    // The applied segment is named on screen, and the manual controls stand down.
    expect(document.body.textContent).toContain('Segment: Volunteers');
    const statusSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by constituent status"]'
    );
    expect(statusSelect?.disabled).toBe(true);
  });

  it('passes multi-valued segment dimensions through as lists', async () => {
    const segmentsBtn = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.trim() === 'Segments');
    await act(async () => {
      segmentsBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    const segmentCard = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.includes('Multi-status') ?? false);
    expect(segmentCard).not.toBeUndefined();
    await act(async () => {
      segmentCard?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(getCRMContacts).toHaveBeenCalledWith(
      expect.objectContaining({ statusList: ['donor', 'choir'] })
    );
  });

  it('clearing the applied segment returns to manual filters', async () => {
    const segmentsBtn = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.trim() === 'Segments');
    await act(async () => {
      segmentsBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    const segmentCard = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.includes('Volunteers') ?? false);
    await act(async () => {
      segmentCard?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.body.textContent).toContain('Segment: Volunteers');

    const clearBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Clear applied segment"]'
    );
    expect(clearBtn).not.toBeNull();
    await act(async () => {
      clearBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.body.textContent).not.toContain('Segment: Volunteers');
    // The read goes back through the (neutral) manual controls.
    expect(getCRMContacts).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: undefined, tag: undefined, district: undefined })
    );
  });

  it('filters timeline activities and tasks in the detail view', async () => {
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    // Check timeline shows both activities initially
    expect(document.body.textContent).toContain('Note 1');
    expect(document.body.textContent).toContain('Broadcast Sent');

    // Filter to Notes only
    const notesTab = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Notes (1)') ?? false
    );
    expect(notesTab).not.toBeUndefined();
    await act(async () => {
      notesTab?.click();
    });
    expect(document.body.textContent).toContain('Note 1');
    expect(document.body.textContent).not.toContain('Broadcast Sent');

    // Filter tasks
    const openTasksTab = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.includes('Open (1)') ?? false);
    expect(openTasksTab).not.toBeUndefined();
    await act(async () => {
      openTasksTab?.click();
    });
    expect(document.body.textContent).toContain('Call voter');
    expect(document.body.textContent).not.toContain('Sent sticker');
  });

  it('filters constituents by tag dropdown and allows clearing filter', async () => {
    const tagSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by tag"]'
    );
    expect(tagSelect).not.toBeNull();
    await act(async () => {
      if (tagSelect) {
        tagSelect.value = 'volunteer';
        tagSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    expect(getCRMContacts).toHaveBeenCalledWith(expect.objectContaining({ tag: 'volunteer' }));

    // Verify active tag filter badge is displayed
    expect(document.body.textContent).toContain('Filtered by #volunteer');

    // Clear tag filter
    const clearBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove active tag filter"]'
    );
    expect(clearBtn).not.toBeNull();
    await act(async () => {
      clearBtn?.click();
    });
    expect(getCRMContacts).toHaveBeenCalledWith(expect.objectContaining({ tag: undefined }));
  });

  it('filters constituents when clicking tag badge in constituent 360 card', async () => {
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const tagFilterBadgeBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Filter constituents by tag test"]'
    );
    expect(tagFilterBadgeBtn).not.toBeNull();
    await act(async () => {
      tagFilterBadgeBtn?.click();
    });
    expect(getCRMContacts).toHaveBeenCalledWith(expect.objectContaining({ tag: 'test' }));
  });

  it('toggles select-all and individual contact checkboxes', async () => {
    const selectAllCheckbox = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Select all constituents on page"]'
    );
    expect(selectAllCheckbox).not.toBeNull();

    // Select all
    await act(async () => {
      selectAllCheckbox?.click();
    });
    expect(document.body.textContent).toContain('1 selected');
    expect(document.body.textContent).toContain('Bulk Actions (1)');

    // Deselect individual
    const contactCheckbox = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Select Test Person"]'
    );
    expect(contactCheckbox).not.toBeNull();
    await act(async () => {
      contactCheckbox?.click();
    });
    expect(document.body.textContent).toContain('Select all (1)');
    expect(document.body.textContent).not.toContain('Bulk Actions (1)');
  });

  it('clears the bulk selection when the search changes', async () => {
    await selectAllConstituents();
    await changeFilterValue('input[placeholder^="Search constituents"]', 'test');

    expect(document.body.textContent).not.toContain('Bulk Actions (1)');
    expect(getCRMContacts).toHaveBeenLastCalledWith(expect.objectContaining({ query: 'test' }));
  });

  it.each([
    [
      'consent',
      'select[aria-label="Filter by email consent"]',
      'opted_out',
      { consent: 'opted_out' },
    ],
    ['status', 'select[aria-label="Filter by constituent status"]', 'donor', { status: 'donor' }],
    ['tag', 'select[aria-label="Filter by tag"]', 'volunteer', { tag: 'volunteer' }],
    ['district', 'input[aria-label="Filter by district"]', 'CA-06', { district: 'CA-06' }],
  ] as const)(
    'clears the bulk selection when the %s filter changes',
    async (_label, selector, value, expected) => {
      await selectAllConstituents();
      await changeFilterValue(selector, value);

      expect(document.body.textContent).not.toContain('Bulk Actions (1)');
      expect(getCRMContacts).toHaveBeenLastCalledWith(expect.objectContaining(expected));
    }
  );

  it('clears the bulk selection when filters are reset', async () => {
    await changeFilterValue('select[aria-label="Filter by constituent status"]', 'donor');
    await selectAllConstituents();

    const resetAllBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Reset all filters"]'
    );
    expect(resetAllBtn).not.toBeNull();
    await act(async () => {
      resetAllBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(document.body.textContent).not.toContain('Bulk Actions (1)');
    expect(getCRMContacts).toHaveBeenLastCalledWith(expect.objectContaining({ status: undefined }));
  });

  it('clears the bulk selection when a segment is applied or cleared', async () => {
    await selectAllConstituents();

    const segmentsBtn = findButtonByText('Segments');
    expect(segmentsBtn).not.toBeUndefined();
    await act(async () => {
      segmentsBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    // This segment has no query or consent, so only its status list changes
    // the key; the Volunteers segment would hide a missing segment-list key.
    const segmentCard = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.includes('Multi-status') ?? false);
    expect(segmentCard).not.toBeUndefined();
    await act(async () => {
      segmentCard?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(document.body.textContent).not.toContain('Bulk Actions (1)');

    await selectAllConstituents();
    const clearSegmentBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Clear applied segment"]'
    );
    expect(clearSegmentBtn).not.toBeNull();
    await act(async () => {
      clearSegmentBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(document.body.textContent).not.toContain('Bulk Actions (1)');
  });

  it('keeps the bulk selection when only the page changes', async () => {
    await selectAllConstituents();
    getCRMContacts.mockResolvedValueOnce({
      contacts: [SECOND_PAGE_CONTACT],
      totalCount: 30,
    });

    const nextButton = findButtonByText('Next');
    expect(nextButton).not.toBeUndefined();
    await act(async () => {
      nextButton?.click();
      await new Promise((r) => setTimeout(r, 50));
    });

    // The selected page-one contact is off-screen, but its selection survives.
    expect(document.body.textContent).toContain('second@test.org');
    expect(document.body.textContent).not.toContain('test@test.org');
    expect(document.body.textContent).toContain('Bulk Actions (1)');
  });

  it('uses the shared bulk order and labels for the 360 panel bulk controls', async () => {
    const selectAllCheckbox = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Select all constituents on page"]'
    );
    expect(selectAllCheckbox).not.toBeNull();
    await act(async () => {
      selectAllCheckbox?.click();
    });

    const bulkStatusSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Bulk update status"]'
    );
    const bulkConsentSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Bulk update consent"]'
    );
    expect(bulkStatusSelect).not.toBeNull();
    expect(bulkConsentSelect).not.toBeNull();

    const renderedOptions = (select: HTMLSelectElement) =>
      Array.from(select.options)
        .filter((option) => option.value !== '')
        .map((option) => [option.value, option.textContent?.trim()]);

    expect(renderedOptions(bulkStatusSelect as HTMLSelectElement)).toEqual(
      CRM_CONTACT_BULK_STATUS_OPTIONS.map(({ value, compactLabel }) => [value, compactLabel])
    );
    expect(renderedOptions(bulkConsentSelect as HTMLSelectElement)).toEqual(
      CRM_CONTACT_BULK_CONSENT_OPTIONS.map(({ value, bulkLabel }) => [value, bulkLabel])
    );
  });

  it('shows a bulk preflight summary and waits for confirmation', async () => {
    await selectAllConstituents();

    const bulkStatusSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Bulk update status"]'
    );
    expect(bulkStatusSelect).not.toBeNull();
    await act(async () => {
      if (bulkStatusSelect) {
        bulkStatusSelect.value = 'organizer';
        bulkStatusSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(previewBulkCRMContactUpdate).toHaveBeenCalledWith({
      contactIds: ['c1'],
      status: 'organizer',
    });
    expect(bulkUpdateCRMContacts).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Review bulk change');
    expect(document.body.textContent).toContain('Current status distribution');
    expect(document.body.textContent).toContain('Set status to Organizer');

    const cancel = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.trim() === 'Cancel'
    );
    expect(cancel).not.toBeUndefined();
    await act(async () => cancel?.click());
    expect(bulkUpdateCRMContacts).not.toHaveBeenCalled();
  });

  it('performs bulk status update for selected constituents', async () => {
    const selectAllCheckbox = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Select all constituents on page"]'
    );
    expect(selectAllCheckbox).not.toBeNull();
    await act(async () => {
      selectAllCheckbox?.click();
    });

    const bulkStatusSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Bulk update status"]'
    );
    expect(bulkStatusSelect).not.toBeNull();
    await act(async () => {
      if (bulkStatusSelect) {
        bulkStatusSelect.value = 'organizer';
        bulkStatusSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await confirmBulkPreflight();

    expect(bulkUpdateCRMContacts).toHaveBeenCalledWith(
      expect.objectContaining({
        contactIds: ['c1'],
        status: 'organizer',
      })
    );
  });

  it('warns when a bulk status update succeeds but its audit row cannot be written', async () => {
    bulkUpdateCRMContacts.mockResolvedValueOnce({
      success: true,
      updatedCount: 1,
      warning: AUDIT_WARNING,
    });
    await selectAllConstituents();

    const bulkStatusSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Bulk update status"]'
    );
    expect(bulkStatusSelect).not.toBeNull();
    await act(async () => {
      if (bulkStatusSelect) {
        bulkStatusSelect.value = 'organizer';
        bulkStatusSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await confirmBulkPreflight();

    expect(toast.warning).toHaveBeenCalledWith(AUDIT_WARNING);
  });

  it('performs bulk consent update for selected constituents', async () => {
    const selectAllCheckbox = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Select all constituents on page"]'
    );
    expect(selectAllCheckbox).not.toBeNull();
    await act(async () => {
      selectAllCheckbox?.click();
    });

    const bulkConsentSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Bulk update consent"]'
    );
    expect(bulkConsentSelect).not.toBeNull();
    await act(async () => {
      if (bulkConsentSelect) {
        bulkConsentSelect.value = 'opted_in';
        bulkConsentSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await confirmBulkPreflight();

    expect(bulkUpdateCRMContacts).toHaveBeenCalledWith(
      expect.objectContaining({
        contactIds: ['c1'],
        consent: 'opted_in',
      })
    );
  });

  it('performs bulk add tag for selected constituents', async () => {
    const selectAllCheckbox = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Select all constituents on page"]'
    );
    expect(selectAllCheckbox).not.toBeNull();
    await act(async () => {
      selectAllCheckbox?.click();
    });

    const tagInput = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Bulk tag name input"]'
    );
    expect(tagInput).not.toBeNull();
    await act(async () => {
      if (tagInput) {
        const nativeSetter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value'
        )?.set;
        nativeSetter?.call(tagInput, 'canvass2026');
        tagInput.dispatchEvent(new Event('input', { bubbles: true }));
        tagInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    const applyTagBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Apply bulk tag"]'
    );
    expect(applyTagBtn).not.toBeNull();
    await act(async () => {
      applyTagBtn?.click();
    });
    await confirmBulkPreflight();

    expect(bulkUpdateCRMContacts).toHaveBeenCalledWith(
      expect.objectContaining({
        contactIds: ['c1'],
        addTags: ['canvass2026'],
      })
    );
  });

  it('performs bulk delete for selected constituents and shows the audit warning', async () => {
    bulkDeleteCRMContacts.mockResolvedValueOnce({
      success: true,
      deletedCount: 1,
      warning: AUDIT_WARNING,
    });
    const selectAllCheckbox = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Select all constituents on page"]'
    );
    expect(selectAllCheckbox).not.toBeNull();
    await act(async () => {
      selectAllCheckbox?.click();
    });

    const bulkDeleteTrigger = document.body.querySelector<HTMLButtonElement>(
      'button[data-label="Delete 1 constituents"]'
    );
    expect(bulkDeleteTrigger).not.toBeNull();
    await act(async () => {
      bulkDeleteTrigger?.click();
    });

    expect(bulkDeleteCRMContacts).toHaveBeenCalledWith(['c1']);
    expect(toast.warning).toHaveBeenCalledWith(AUDIT_WARNING);
  });

  it('filters constituents by district input and clears filter', async () => {
    const districtInput = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Filter by district"]'
    );
    expect(districtInput).not.toBeNull();
    await act(async () => {
      if (districtInput) {
        const nativeSetter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value'
        )?.set;
        nativeSetter?.call(districtInput, 'CA-06');
        districtInput.dispatchEvent(new Event('input', { bubbles: true }));
        districtInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    expect(getCRMContacts).toHaveBeenCalledWith(expect.objectContaining({ district: 'CA-06' }));

    const clearDistrictBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Clear district filter"]'
    );
    expect(clearDistrictBtn).not.toBeNull();
    await act(async () => {
      clearDistrictBtn?.click();
    });

    expect(getCRMContacts).toHaveBeenCalledWith(expect.objectContaining({ district: undefined }));
  });

  it('updates email consent immediately on constituent 360 card and refreshes timeline', async () => {
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const optOutBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Opted out'
    );
    expect(optOutBtn).not.toBeUndefined();

    await act(async () => {
      optOutBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    expect(setCRMEmailConsent).toHaveBeenCalledWith({
      contactId: 'c1',
      doNotEmail: 'opted_out',
    });
    expect(getCRMContactDetail).toHaveBeenCalledWith('c1');
  });

  it('clicks district button on constituent 360 card to filter directory by that district', async () => {
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const districtFilterBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Filter directory by district CA-06"]'
    );
    expect(districtFilterBtn).not.toBeNull();
    await act(async () => {
      districtFilterBtn?.click();
    });

    expect(getCRMContacts).toHaveBeenCalledWith(expect.objectContaining({ district: 'CA-06' }));
    expect(document.body.textContent).toContain('District: CA-06');
  });

  it('performs bulk district assignment for selected constituents', async () => {
    const selectAllCheckbox = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Select all constituents on page"]'
    );
    expect(selectAllCheckbox).not.toBeNull();
    await act(async () => {
      selectAllCheckbox?.click();
    });

    const districtInput = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Bulk district input"]'
    );
    expect(districtInput).not.toBeNull();
    await act(async () => {
      if (districtInput) {
        const nativeSetter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value'
        )?.set;
        nativeSetter?.call(districtInput, 'CA-03');
        districtInput.dispatchEvent(new Event('input', { bubbles: true }));
        districtInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    const applyDistrictBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Apply bulk district"]'
    );
    expect(applyDistrictBtn).not.toBeNull();
    await act(async () => {
      applyDistrictBtn?.click();
    });
    await confirmBulkPreflight();

    expect(bulkUpdateCRMContacts).toHaveBeenCalledWith(
      expect.objectContaining({
        contactIds: ['c1'],
        district: 'CA-03',
      })
    );
  });

  it('resets all filters when clicking the Reset all button', async () => {
    const statusSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by constituent status"]'
    );
    expect(statusSelect).not.toBeNull();
    await act(async () => {
      if (statusSelect) {
        statusSelect.value = 'donor';
        statusSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    const districtInput = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Filter by district"]'
    );
    expect(districtInput).not.toBeNull();
    await act(async () => {
      if (districtInput) {
        const nativeSetter = Object.getOwnPropertyDescriptor(
          window.HTMLInputElement.prototype,
          'value'
        )?.set;
        nativeSetter?.call(districtInput, 'CA-06');
        districtInput.dispatchEvent(new Event('input', { bubbles: true }));
        districtInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    expect(document.body.textContent).toContain('Status: Donor');
    expect(document.body.textContent).toContain('District: CA-06');

    const resetAllBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Reset all filters"]'
    );
    expect(resetAllBtn).not.toBeNull();

    await act(async () => {
      resetAllBtn?.click();
    });

    expect(getCRMContacts).toHaveBeenCalledWith(
      expect.objectContaining({
        status: undefined,
        district: undefined,
        query: undefined,
        consent: undefined,
        tag: undefined,
      })
    );

    const resetAllAfter = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Reset all filters"]'
    );
    expect(resetAllAfter).toBeNull();
  });

  it('removes individual status and consent filter chips', async () => {
    const consentSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by email consent"]'
    );
    expect(consentSelect).not.toBeNull();
    await act(async () => {
      if (consentSelect) {
        consentSelect.value = 'opted_in';
        consentSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });

    expect(document.body.textContent).toContain('Consent: Opted in');

    const removeConsentBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove consent filter"]'
    );
    expect(removeConsentBtn).not.toBeNull();
    await act(async () => {
      removeConsentBtn?.click();
    });

    expect(getCRMContacts).toHaveBeenCalledWith(expect.objectContaining({ consent: undefined }));
    expect(document.body.textContent).not.toContain('Consent: Opted in');
  });

  it('supports mobile back navigation to return to directory from constituent 360 card', async () => {
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const backBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Back to constituents"]'
    );
    expect(backBtn).not.toBeNull();

    await act(async () => {
      backBtn?.click();
    });

    expect(document.body.textContent).toContain('Select a constituent to view details');
  });

  it('supports mobile back navigation from segments view', async () => {
    const segmentsBtn = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.trim() === 'Segments');
    expect(segmentsBtn).not.toBeUndefined();
    await act(async () => {
      segmentsBtn?.click();
    });

    const backBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Back to constituents"]'
    );
    expect(backBtn).not.toBeNull();

    await act(async () => {
      backBtn?.click();
    });

    expect(document.body.textContent).toContain('Select a constituent to view details');
  });

  it('filters activities to system events and auto-focuses new note input', async () => {
    const contactBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Test Person') ?? false
    );
    expect(contactBtn).not.toBeUndefined();
    await act(async () => {
      contactBtn?.click();
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });

    const systemFilterBtn = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.includes('System (') ?? false);
    expect(systemFilterBtn).not.toBeUndefined();

    await act(async () => {
      systemFilterBtn?.click();
    });

    expect(systemFilterBtn?.className).toContain('bg-primary');
    expect(document.body.textContent).toContain('Broadcast Sent');

    const newNoteBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Add new note"]'
    );
    expect(newNoteBtn).not.toBeNull();

    await act(async () => {
      newNoteBtn?.click();
    });

    const noteTitleInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Note title (e.g. Call summary)…"]'
    );
    expect(noteTitleInput).not.toBeNull();
  });

  it('switches between Constituents, Events, Newsletters, and Links tabs', async () => {
    // Check initial tab is Constituents
    expect(document.body.textContent).toContain('Constituents');

    // Switch to Events tab
    const eventsTabBtn = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.trim() === 'Events');
    expect(eventsTabBtn).not.toBeUndefined();
    await act(async () => {
      eventsTabBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.body.textContent).toContain('New Event');

    // Switch to Newsletters tab
    const newsTabBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Newsletters'
    );
    expect(newsTabBtn).not.toBeUndefined();
    await act(async () => {
      newsTabBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.body.textContent).toContain('New Bulletin');
    expect(document.body.textContent).toContain('Add News');
    expect(
      document.body.querySelector<HTMLAnchorElement>('a[href="/admin/content/new?type=post"]')
    ).toHaveProperty('target', '_blank');

    // Switch to Links tab
    const linksTabBtn = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.trim() === 'Links');
    expect(linksTabBtn).not.toBeUndefined();
    await act(async () => {
      linksTabBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(document.body.textContent).toContain('New Coalition Link');
    expect(document.body.textContent).toContain('Indivisible National');
  });

  it('shows the server error when a status update fails', async () => {
    saveCRMContact.mockResolvedValueOnce({ success: false, error: 'Status write failed' });
    await selectTestPerson();
    const statusDropdown = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Update constituent status"]'
    );
    expect(statusDropdown).not.toBeNull();
    await act(async () => {
      if (statusDropdown) {
        statusDropdown.value = 'active_volunteer';
        statusDropdown.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise((r) => setTimeout(r, 50));
      }
    });
    expect(toast.error).toHaveBeenCalledWith('Status write failed');
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('shows the server error when adding a tag fails', async () => {
    saveCRMContact.mockResolvedValueOnce({ success: false, error: 'Tag write failed' });
    await selectTestPerson();
    const addTagBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Add Tag'
    );
    expect(addTagBtn).not.toBeUndefined();
    await act(async () => {
      addTagBtn?.click();
    });
    const tagInput = document.body.querySelector<HTMLInputElement>('input[placeholder^="New tag"]');
    expect(tagInput).not.toBeNull();
    if (tagInput) await setFieldValue(tagInput, 'newtag');
    const submitBtn = document.body.querySelector<HTMLButtonElement>('button[title="Add tag"]');
    expect(submitBtn).not.toBeNull();
    await act(async () => {
      submitBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(toast.error).toHaveBeenCalledWith('Tag write failed');
  });

  it('shows the server error when removing a tag fails', async () => {
    saveCRMContact.mockResolvedValueOnce({ success: false, error: 'Tag remove failed' });
    await selectTestPerson();
    const removeBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Remove tag test"]'
    );
    expect(removeBtn).not.toBeNull();
    await act(async () => {
      removeBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(toast.error).toHaveBeenCalledWith('Tag remove failed');
  });

  it('shows the server error when a consent update fails', async () => {
    setCRMEmailConsent.mockResolvedValueOnce({ success: false, error: 'Consent write failed' });
    await selectTestPerson();
    const optOutBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Opted out'
    );
    expect(optOutBtn).not.toBeUndefined();
    await act(async () => {
      optOutBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(toast.error).toHaveBeenCalledWith('Consent write failed');
  });

  it('shows the server error when a bulk status update fails', async () => {
    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: false, error: 'Bulk status failed' });
    await selectAllConstituents();
    const bulkStatusSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Bulk update status"]'
    );
    expect(bulkStatusSelect).not.toBeNull();
    await act(async () => {
      if (bulkStatusSelect) {
        bulkStatusSelect.value = 'organizer';
        bulkStatusSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await confirmBulkPreflight();
    expect(toast.error).toHaveBeenCalledWith('Bulk status failed');
  });

  it('shows the server error when a bulk consent update fails', async () => {
    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: false, error: 'Bulk consent failed' });
    await selectAllConstituents();
    const bulkConsentSelect = document.body.querySelector<HTMLSelectElement>(
      'select[aria-label="Bulk update consent"]'
    );
    expect(bulkConsentSelect).not.toBeNull();
    await act(async () => {
      if (bulkConsentSelect) {
        bulkConsentSelect.value = 'opted_in';
        bulkConsentSelect.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    await confirmBulkPreflight();
    expect(toast.error).toHaveBeenCalledWith('Bulk consent failed');
  });

  it('shows the server error when a bulk tag update fails', async () => {
    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: false, error: 'Bulk tag failed' });
    await selectAllConstituents();
    const tagInput = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Bulk tag name input"]'
    );
    expect(tagInput).not.toBeNull();
    if (tagInput) await setFieldValue(tagInput, 'canvass2026');
    const applyTagBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Apply bulk tag"]'
    );
    expect(applyTagBtn).not.toBeNull();
    await act(async () => {
      applyTagBtn?.click();
    });
    await confirmBulkPreflight();
    expect(toast.error).toHaveBeenCalledWith('Bulk tag failed');
  });

  it('shows the server error when a bulk district update fails', async () => {
    bulkUpdateCRMContacts.mockResolvedValueOnce({ success: false, error: 'Bulk district failed' });
    await selectAllConstituents();
    const districtInput = document.body.querySelector<HTMLInputElement>(
      'input[aria-label="Bulk district input"]'
    );
    expect(districtInput).not.toBeNull();
    if (districtInput) await setFieldValue(districtInput, 'CA-06');
    const applyDistrictBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Apply bulk district"]'
    );
    expect(applyDistrictBtn).not.toBeNull();
    await act(async () => {
      applyDistrictBtn?.click();
    });
    await confirmBulkPreflight();
    expect(toast.error).toHaveBeenCalledWith('Bulk district failed');
  });

  it('shows the server error when a bulk delete fails', async () => {
    bulkDeleteCRMContacts.mockResolvedValueOnce({ success: false, error: 'Bulk delete failed' });
    await selectAllConstituents();
    const bulkDeleteTrigger = document.body.querySelector<HTMLButtonElement>(
      'button[data-label="Delete 1 constituents"]'
    );
    expect(bulkDeleteTrigger).not.toBeNull();
    await act(async () => {
      bulkDeleteTrigger?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(toast.error).toHaveBeenCalledWith('Bulk delete failed');
  });

  it('shows the server error when adding a note fails', async () => {
    addCRMNote.mockResolvedValueOnce({ success: false, error: 'Note add failed' });
    await selectTestPerson();
    const titleInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Note title (e.g. Call summary)…"]'
    );
    expect(titleInput).not.toBeNull();
    if (titleInput) await setFieldValue(titleInput, 'Call summary');
    const addNoteBtn = Array.from(document.body.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.trim() === 'Add Note'
    );
    expect(addNoteBtn).not.toBeUndefined();
    await act(async () => {
      addNoteBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(toast.error).toHaveBeenCalledWith('Note add failed');
  });

  it('shows the server error when updating a note fails', async () => {
    updateCRMNote.mockResolvedValueOnce({ success: false, error: 'Note update failed' });
    await selectTestPerson();
    const editNoteBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Edit note"]'
    );
    expect(editNoteBtn).not.toBeNull();
    await act(async () => {
      editNoteBtn?.click();
    });
    const titleInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Note title"]'
    );
    expect(titleInput).not.toBeNull();
    if (titleInput) await setFieldValue(titleInput, 'Updated note');
    const saveNoteBtn = Array.from(
      document.body.querySelectorAll<HTMLButtonElement>('button')
    ).find((b) => b.textContent?.trim() === 'Save Note');
    expect(saveNoteBtn).not.toBeUndefined();
    await act(async () => {
      saveNoteBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(toast.error).toHaveBeenCalledWith('Note update failed');
  });

  it('shows the server error when deleting a contact fails', async () => {
    deleteCRMContact.mockResolvedValueOnce({ success: false, error: 'Delete failed' });
    await selectTestPerson();
    const deleteTrigger = document.body.querySelector<HTMLButtonElement>(
      'button[data-label="Delete constituent"]'
    );
    expect(deleteTrigger).not.toBeNull();
    await act(async () => {
      deleteTrigger?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(toast.error).toHaveBeenCalledWith('Delete failed');
  });

  it('copies the constituent email and shows clipboard feedback', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    await selectTestPerson();
    vi.useFakeTimers();
    try {
      const copyBtn = document.body.querySelector<HTMLButtonElement>(
        'button[aria-label="Copy email"]'
      );
      expect(copyBtn).not.toBeNull();
      await act(async () => {
        copyBtn?.click();
      });
      expect(writeText).toHaveBeenCalledWith('test@test.org');
      expect(toast.success).toHaveBeenCalledWith('Copied email to clipboard');
      expect(copyBtn?.querySelector('svg')?.getAttribute('class') ?? '').toContain(
        'text-emerald-500'
      );
      vi.clearAllTimers();
    } finally {
      vi.useRealTimers();
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        configurable: true,
      });
    }
  });

  it('adds a note from the constituent timeline and clears the form', async () => {
    await selectTestPerson();
    const titleInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Note title (e.g. Call summary)…"]'
    );
    expect(titleInput).not.toBeNull();
    if (titleInput) await setFieldValue(titleInput, 'Call summary');
    const descInput = document.body.querySelector<HTMLTextAreaElement>(
      'textarea[placeholder="Details or action items (optional)…"]'
    );
    expect(descInput).not.toBeNull();
    if (descInput) await setFieldValue(descInput, 'Follow up next week');
    const addNoteBtn = findButtonByText('Add Note');
    expect(addNoteBtn).not.toBeUndefined();
    await act(async () => {
      addNoteBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(addCRMNote).toHaveBeenCalledWith({
      contactId: 'c1',
      title: 'Call summary',
      description: 'Follow up next week',
    });
    expect(toast.success).toHaveBeenCalledWith('Note added');
    expect(titleInput?.value).toBe('');
    expect(descInput?.value).toBe('');
  });

  it('updates a note from the constituent timeline', async () => {
    await selectTestPerson();
    const editNoteBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="Edit note"]'
    );
    expect(editNoteBtn).not.toBeNull();
    await act(async () => {
      editNoteBtn?.click();
    });
    const titleInput = document.body.querySelector<HTMLInputElement>(
      'input[placeholder="Note title"]'
    );
    expect(titleInput).not.toBeNull();
    if (titleInput) await setFieldValue(titleInput, 'Updated note');
    const saveNoteBtn = findButtonByText('Save Note');
    expect(saveNoteBtn).not.toBeUndefined();
    await act(async () => {
      saveNoteBtn?.click();
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(updateCRMNote).toHaveBeenCalledWith({
      activityId: 'a1',
      title: 'Updated note',
      description: 'Body',
    });
    expect(toast.success).toHaveBeenCalledWith('Note updated');
  });
});
