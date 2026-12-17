// @vitest-environment jsdom-same-realm
'use client';
(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

import { act, type Dispatch, type FormEvent, type SetStateAction, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CrmHookHarness,
  createCrmHookHarness,
} from '@/components/visual-edit/__tests__/crm-hook-harness';
import { useCrmPanelContactDetail } from '@/components/visual-edit/useCrmPanelContactDetail';
import type { CRMActivity, CRMContact, CRMContactStatus, CRMTask } from '@/types/unified';

const addCRMNote = vi.hoisted(() => vi.fn());
const deleteCRMContact = vi.hoisted(() => vi.fn());
const getCRMContactDetail = vi.hoisted(() => vi.fn());
const getCRMTasksForContact = vi.hoisted(() => vi.fn());
const saveCRMContact = vi.hoisted(() => vi.fn());
const setCRMEmailConsent = vi.hoisted(() => vi.fn());
const updateCRMNote = vi.hoisted(() => vi.fn());

const toast = vi.hoisted(() => ({
  success: vi.fn(),
  warning: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
}));

vi.mock('sonner', () => ({ toast }));
vi.mock('@/lib/actions/crm', () => ({
  addCRMNote,
  deleteCRMContact,
  getCRMContactDetail,
  getCRMTasksForContact,
  saveCRMContact,
  setCRMEmailConsent,
  updateCRMNote,
}));

const CONTACT = {
  id: 'c1',
  email: 'test@test.org',
  first_name: 'Test',
  last_name: 'Person',
  do_not_email: false,
  tags: ['Test', 'choir'],
  status: 'supporter',
  phone: '555-0100',
  address: '1 Main St',
  city: 'Sacramento',
  zip_code: '95814',
  district: 'CA-06',
  notes: 'Existing note',
  total_donated_cents: 0,
  source: 'manual',
  updated_at: '2026-01-01T00:00:00Z',
} as unknown as CRMContact;

const TASKS = [
  { id: 't1', title: 'Open task', status: 'open' },
  { id: 't2', title: 'Done task', status: 'done' },
] as unknown as CRMTask[];

const ACTIVITIES = [
  { id: 'a1', type: 'note', title: 'Note 1', description: 'First' },
  { id: 'a2', type: 'system', title: 'Broadcast Sent' },
  { id: 'a3', type: 'note', title: 'Note 2', description: 'Second' },
] as unknown as CRMActivity[];

type DetailApi = ReturnType<typeof useCrmPanelContactDetail>;

function formEvent() {
  const preventDefault = vi.fn();
  return {
    event: { preventDefault } as unknown as FormEvent,
    preventDefault,
  };
}

describe('useCrmPanelContactDetail', () => {
  let harness: CrmHookHarness<DetailApi> | null = null;
  let api!: DetailApi;
  let currentContact: CRMContact | null;
  let setContact!: Dispatch<SetStateAction<CRMContact | null>>;
  let loadContacts = vi.fn<() => void>();
  let loadTags = vi.fn<() => void>();

  async function flush() {
    if (harness) await harness.flush();
  }

  async function mount(initialContact: CRMContact | null = CONTACT) {
    loadContacts = vi.fn<() => void>();
    loadTags = vi.fn<() => void>();
    harness = createCrmHookHarness(() => {
      const [contact, setSelectedContact] = useState<CRMContact | null>(initialContact);
      currentContact = contact;
      setContact = setSelectedContact;
      api = useCrmPanelContactDetail({
        selectedContact: contact,
        setSelectedContact,
        loadContacts,
        loadTags,
      });
      return api;
    });
    await harness.mount();
  }

  beforeEach(() => {
    vi.clearAllMocks();
    getCRMTasksForContact.mockResolvedValue(TASKS);
    getCRMContactDetail.mockResolvedValue({ ...CONTACT, activities: ACTIVITIES });
    deleteCRMContact.mockResolvedValue({ success: true });
    setCRMEmailConsent.mockResolvedValue({ success: true });
    saveCRMContact.mockResolvedValue({ success: true, updatedAt: '2026-02-02T00:00:00Z' });
    addCRMNote.mockResolvedValue({ success: true });
    updateCRMNote.mockResolvedValue({ success: true });
  });

  afterEach(() => {
    harness?.unmount();
    harness = null;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('loads tasks and timeline for the selected contact and clears them when deselected', async () => {
    await mount();

    expect(getCRMTasksForContact).toHaveBeenCalledWith('c1');
    expect(getCRMContactDetail).toHaveBeenCalledWith('c1');
    expect(api.tasks).toEqual(TASKS);
    expect(api.activities).toEqual(ACTIVITIES);
    expect(api.filteredTasks).toEqual(TASKS);
    expect(api.filteredActivities).toEqual(ACTIVITIES);
    expect(api.notesCount).toBe(2);
    expect(api.systemCount).toBe(1);

    await act(async () => {
      setContact(null);
    });
    await flush();

    expect(api.tasks).toEqual([]);
    expect(api.activities).toEqual([]);
    expect(getCRMTasksForContact).toHaveBeenCalledTimes(1);
    expect(getCRMContactDetail).toHaveBeenCalledTimes(1);
  });

  it('does not fetch detail or timeline when no contact is selected', async () => {
    await mount(null);
    expect(getCRMTasksForContact).not.toHaveBeenCalled();
    expect(getCRMContactDetail).not.toHaveBeenCalled();
    expect(api.tasks).toEqual([]);
    expect(api.activities).toEqual([]);
  });

  it('slices the timeline to the newest 50 activities', async () => {
    const many = Array.from({ length: 60 }, (_, index) => ({
      id: `a-${index}`,
      type: 'note',
      title: `Note ${index}`,
    })) as unknown as CRMActivity[];
    getCRMContactDetail.mockResolvedValueOnce({ ...CONTACT, activities: many });

    await mount();

    expect(api.activities).toHaveLength(50);
    expect(api.activities[0]?.id).toBe('a-0');
    expect(api.activities[49]?.id).toBe('a-49');
  });

  it('reports task and timeline load failures with server and fallback messages', async () => {
    getCRMTasksForContact.mockRejectedValueOnce(new Error('Tasks down'));
    getCRMContactDetail.mockRejectedValueOnce(new Error('Timeline down'));
    await mount();

    expect(toast.error).toHaveBeenCalledWith('Tasks down');
    expect(toast.error).toHaveBeenCalledWith('Timeline down');
    expect(api.tasksLoading).toBe(false);
    expect(api.activitiesLoading).toBe(false);

    getCRMTasksForContact.mockRejectedValueOnce('bad');
    getCRMContactDetail.mockRejectedValueOnce('bad');
    await act(async () => {
      await api.loadTasks('c1');
      await api.loadActivities('c1');
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to load tasks');
    expect(toast.error).toHaveBeenCalledWith('Failed to load timeline');
  });

  it('filters activities by notes/system and tasks by open/done', async () => {
    await mount();

    await act(async () => {
      api.setActivityFilter('notes');
    });
    expect(api.filteredActivities).toEqual([ACTIVITIES[0], ACTIVITIES[2]]);

    await act(async () => {
      api.setActivityFilter('system');
    });
    expect(api.filteredActivities).toEqual([ACTIVITIES[1]]);

    await act(async () => {
      api.setActivityFilter('all');
    });
    expect(api.filteredActivities).toEqual(ACTIVITIES);

    await act(async () => {
      api.setTaskFilter('open');
    });
    expect(api.filteredTasks).toEqual([TASKS[0]]);

    await act(async () => {
      api.setTaskFilter('done');
    });
    expect(api.filteredTasks).toEqual([TASKS[1]]);

    await act(async () => {
      api.setTaskFilter('all');
    });
    expect(api.filteredTasks).toEqual(TASKS);
  });

  it('copies text, shows clipboard feedback, and clears it after two seconds', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    const originalClipboard = navigator.clipboard;
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    vi.useFakeTimers();
    try {
      await mount(null);
      await act(async () => {
        api.handleCopy('test@test.org', 'email');
      });

      expect(writeText).toHaveBeenCalledWith('test@test.org');
      expect(api.copiedField).toBe('email');
      expect(toast.success).toHaveBeenCalledWith('Copied email to clipboard');

      await act(async () => {
        vi.advanceTimersByTime(1999);
      });
      expect(api.copiedField).toBe('email');

      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      expect(api.copiedField).toBeNull();

      Object.defineProperty(navigator, 'clipboard', {
        value: undefined,
        configurable: true,
      });
      await act(async () => {
        api.handleCopy('555-0100', 'phone');
      });
      expect(toast.success).toHaveBeenCalledWith('Copied phone to clipboard');
      expect(api.copiedField).toBe('phone');
      await act(async () => {
        vi.advanceTimersByTime(2000);
      });
      expect(api.copiedField).toBeNull();
    } finally {
      Object.defineProperty(navigator, 'clipboard', {
        value: originalClipboard,
        configurable: true,
      });
      vi.useRealTimers();
    }
  });

  it('deletes a contact, clears the selection only when it matches, and reports failures', async () => {
    await mount();
    await act(async () => {
      await api.handleDeleteContact('other');
    });
    expect(deleteCRMContact).toHaveBeenCalledWith('other');
    expect(toast.success).toHaveBeenCalledWith('Contact deleted');
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(currentContact).toBe(CONTACT);

    await act(async () => {
      await api.handleDeleteContact('c1');
    });
    expect(deleteCRMContact).toHaveBeenCalledWith('c1');
    expect(currentContact).toBeNull();

    deleteCRMContact.mockResolvedValueOnce({ success: false, error: 'Delete denied' });
    loadContacts.mockClear();
    await act(async () => {
      await api.handleDeleteContact('c1');
    });
    expect(toast.error).toHaveBeenCalledWith('Delete denied');
    expect(loadContacts).not.toHaveBeenCalled();

    deleteCRMContact.mockRejectedValueOnce('bad');
    await act(async () => {
      await api.handleDeleteContact('c1');
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to delete contact');
  });

  it('updates consent, adopts the tri-state value, refreshes timeline and directory, and reports failures', async () => {
    await mount();

    await act(async () => {
      await api.handleSetConsent('c1', 'opted_out');
    });

    expect(setCRMEmailConsent).toHaveBeenCalledWith({
      contactId: 'c1',
      doNotEmail: 'opted_out',
    });
    expect(currentContact?.do_not_email).toBe(true);
    // Initial load, the explicit refresh, and the selected-contact state refresh.
    expect(getCRMContactDetail).toHaveBeenCalledTimes(3);
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Consent updated');

    await act(async () => {
      await api.handleSetConsent('other', 'unasked');
    });
    expect(setCRMEmailConsent).toHaveBeenLastCalledWith({
      contactId: 'other',
      doNotEmail: 'unasked',
    });
    expect(currentContact?.do_not_email).toBe(true);
    expect(loadContacts).toHaveBeenCalledTimes(2);

    setCRMEmailConsent.mockResolvedValueOnce({ success: false, error: 'Consent denied' });
    await act(async () => {
      await api.handleSetConsent('c1', 'opted_in');
    });
    expect(toast.error).toHaveBeenCalledWith('Consent denied');
    expect(currentContact?.do_not_email).toBe(true);

    setCRMEmailConsent.mockResolvedValueOnce({ success: false });
    await act(async () => {
      await api.handleSetConsent('c1', 'opted_in');
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to update consent');
  });

  it('updates status with the full payload, adopts updatedAt or keeps the previous one, and reports failures', async () => {
    await mount();

    await act(async () => {
      await api.handleSetStatus('active_volunteer' as CRMContactStatus);
    });

    expect(saveCRMContact).toHaveBeenCalledWith({
      id: 'c1',
      email: 'test@test.org',
      first_name: 'Test',
      last_name: 'Person',
      phone: '555-0100',
      address: '1 Main St',
      city: 'Sacramento',
      zip_code: '95814',
      district: 'CA-06',
      notes: 'Existing note',
      tags: ['Test', 'choir'],
      status: 'active_volunteer',
      updated_at: '2026-01-01T00:00:00Z',
    });
    expect(currentContact?.status).toBe('active_volunteer');
    expect(currentContact?.updated_at).toBe('2026-02-02T00:00:00Z');
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Status updated to active volunteer');

    saveCRMContact.mockResolvedValueOnce({ success: true });
    await act(async () => {
      await api.handleSetStatus('donor');
    });
    expect(currentContact?.status).toBe('donor');
    expect(currentContact?.updated_at).toBe('2026-02-02T00:00:00Z');

    saveCRMContact.mockResolvedValueOnce({ success: false, error: 'Status denied' });
    loadContacts.mockClear();
    await act(async () => {
      await api.handleSetStatus('organizer');
    });
    expect(toast.error).toHaveBeenCalledWith('Status denied');
    expect(currentContact?.status).toBe('donor');
    expect(loadContacts).not.toHaveBeenCalled();

    saveCRMContact.mockResolvedValueOnce({ success: false });
    await act(async () => {
      await api.handleSetStatus('organizer');
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to update status');
    expect(currentContact?.status).toBe('donor');
    expect(loadContacts).not.toHaveBeenCalled();
  });

  it('does nothing for status when no contact is selected', async () => {
    await mount(null);
    await act(async () => {
      await api.handleSetStatus('donor');
    });
    expect(saveCRMContact).not.toHaveBeenCalled();
  });

  it('adds a normalized tag, rejects case-insensitive duplicates, and refreshes directory tags', async () => {
    await mount();
    await act(async () => {
      api.setNewTagInput('draft');
      api.setIsAddingTag(true);
    });

    await act(async () => {
      await api.handleAddTag('Test');
    });
    expect(saveCRMContact).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('Tag "test" already exists');

    saveCRMContact.mockResolvedValueOnce({ success: true, updatedAt: '2026-03-03T00:00:00Z' });
    await act(async () => {
      await api.handleAddTag('  NewTag  ');
    });

    expect(saveCRMContact).toHaveBeenCalledWith({
      id: 'c1',
      email: 'test@test.org',
      first_name: 'Test',
      last_name: 'Person',
      phone: '555-0100',
      address: '1 Main St',
      city: 'Sacramento',
      zip_code: '95814',
      district: 'CA-06',
      notes: 'Existing note',
      status: 'supporter',
      tags: ['Test', 'choir', 'newtag'],
      updated_at: '2026-01-01T00:00:00Z',
    });
    expect(currentContact?.tags).toEqual(['Test', 'choir', 'newtag']);
    expect(currentContact?.updated_at).toBe('2026-03-03T00:00:00Z');
    expect(api.newTagInput).toBe('');
    expect(api.isAddingTag).toBe(false);
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(loadTags).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Tag "newtag" added');

    saveCRMContact.mockResolvedValueOnce({ success: false, error: 'Tag denied' });
    await act(async () => {
      await api.handleAddTag('other');
    });
    expect(toast.error).toHaveBeenCalledWith('Tag denied');

    saveCRMContact.mockResolvedValueOnce({ success: false });
    await act(async () => {
      await api.handleAddTag('other');
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to add tag');
  });

  it('removes tags case-insensitively and reports remove failures', async () => {
    await mount();

    saveCRMContact.mockResolvedValueOnce({ success: true });
    await act(async () => {
      await api.handleRemoveTag('test');
    });

    expect(saveCRMContact).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'c1',
        tags: ['choir'],
        status: 'supporter',
      })
    );
    expect(currentContact?.tags).toEqual(['choir']);
    expect(loadContacts).toHaveBeenCalledTimes(1);
    expect(loadTags).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Tag "test" removed');

    saveCRMContact.mockResolvedValueOnce({ success: false, error: 'Remove denied' });
    await act(async () => {
      await api.handleRemoveTag('choir');
    });
    expect(toast.error).toHaveBeenCalledWith('Remove denied');

    saveCRMContact.mockResolvedValueOnce({ success: false });
    await act(async () => {
      await api.handleRemoveTag('choir');
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to remove tag');
  });

  it('adds a note with trimmed fields, resets the form on success, and handles failure branches', async () => {
    await mount();
    await act(async () => {
      api.setNewNoteTitle('  Call summary ');
      api.setNewNoteDesc('  Follow up next week ');
    });
    const { event, preventDefault } = formEvent();

    await act(async () => {
      await api.handleAddNote(event);
    });

    expect(preventDefault).toHaveBeenCalled();
    expect(addCRMNote).toHaveBeenCalledWith({
      contactId: 'c1',
      title: 'Call summary',
      description: 'Follow up next week',
    });
    expect(api.newNoteTitle).toBe('');
    expect(api.newNoteDesc).toBe('');
    expect(api.isAddingNote).toBe(false);
    expect(getCRMContactDetail).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledWith('Note added');

    const empty = formEvent();
    await act(async () => {
      api.setNewNoteTitle('   ');
    });
    await act(async () => {
      await api.handleAddNote(empty.event);
    });
    expect(empty.preventDefault).toHaveBeenCalled();
    expect(addCRMNote).toHaveBeenCalledTimes(1);

    addCRMNote.mockResolvedValueOnce({ success: false, error: 'Note denied' });
    await act(async () => {
      api.setNewNoteTitle('Draft note');
    });
    await act(async () => {
      await api.handleAddNote(formEvent().event);
    });
    expect(toast.error).toHaveBeenCalledWith('Note denied');
    expect(api.isAddingNote).toBe(false);
    expect(api.newNoteTitle).toBe('Draft note');

    addCRMNote.mockRejectedValueOnce(new Error('Offline'));
    await act(async () => {
      await api.handleAddNote(formEvent().event);
    });
    expect(toast.error).toHaveBeenCalledWith('Offline');
    expect(api.isAddingNote).toBe(false);

    addCRMNote.mockRejectedValueOnce('bad');
    await act(async () => {
      await api.handleAddNote(formEvent().event);
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to add note');
    expect(api.isAddingNote).toBe(false);
  });

  it('updates a note with trimmed fields, clears editing state on success, and stops on empty titles or failures', async () => {
    await mount();
    await act(async () => {
      api.setEditingNoteId('a1');
      api.setEditingNoteTitle('  Updated title ');
      api.setEditingNoteDesc('  New description ');
    });

    await act(async () => {
      await api.handleUpdateNote('a1');
    });

    expect(updateCRMNote).toHaveBeenCalledWith({
      activityId: 'a1',
      title: 'Updated title',
      description: 'New description',
    });
    expect(api.editingNoteId).toBeNull();
    expect(api.editingNoteTitle).toBe('');
    expect(api.editingNoteDesc).toBe('');
    expect(getCRMContactDetail).toHaveBeenCalledTimes(2);
    expect(toast.success).toHaveBeenCalledWith('Note updated');

    updateCRMNote.mockClear();
    await act(async () => {
      api.setEditingNoteTitle('   ');
    });
    await act(async () => {
      await api.handleUpdateNote('a1');
    });
    expect(updateCRMNote).not.toHaveBeenCalled();

    updateCRMNote.mockResolvedValueOnce({ success: false, error: 'Update denied' });
    await act(async () => {
      api.setEditingNoteId('a1');
      api.setEditingNoteTitle('Title');
    });
    await act(async () => {
      await api.handleUpdateNote('a1');
    });
    expect(toast.error).toHaveBeenCalledWith('Update denied');
    expect(api.editingNoteId).toBe('a1');

    updateCRMNote.mockResolvedValueOnce({ success: false });
    await act(async () => {
      await api.handleUpdateNote('a1');
    });
    expect(toast.error).toHaveBeenCalledWith('Failed to update note');
    expect(api.editingNoteId).toBe('a1');
  });

  it('does nothing for note mutations when no contact is selected', async () => {
    await mount(null);
    const { event } = formEvent();
    await act(async () => {
      api.setNewNoteTitle('Draft');
      await api.handleAddNote(event);
      await api.handleUpdateNote('a1');
      await api.handleAddTag('choir');
      await api.handleRemoveTag('choir');
    });
    expect(addCRMNote).not.toHaveBeenCalled();
    expect(updateCRMNote).not.toHaveBeenCalled();
    expect(saveCRMContact).not.toHaveBeenCalled();
  });
});
