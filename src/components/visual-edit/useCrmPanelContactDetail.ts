'use client';

import {
  type Dispatch,
  type FormEvent,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import { buildCrmContactSavePayload } from '@/components/visual-edit/crm-contact-save-payload';
import { runCrmMutation } from '@/components/visual-edit/crm-mutation';
import {
  addCRMNote,
  deleteCRMContact,
  getCRMContactDetail,
  getCRMTasksForContact,
  saveCRMContact,
  setCRMEmailConsent,
  updateCRMNote,
} from '@/lib/actions/crm';
import { crmContactDoNotEmail } from '@/lib/crm-contact-options';
import type {
  ConsentDecision,
  CRMActivity,
  CRMContact,
  CRMContactStatus,
  CRMTask,
} from '@/types/unified';

export interface UseCrmPanelContactDetailOptions {
  selectedContact: CRMContact | null;
  setSelectedContact: Dispatch<SetStateAction<CRMContact | null>>;
  loadContacts: () => void;
  loadTags: () => void;
}

/**
 * Selected-contact detail state and actions for the CRM panel.
 *
 * Owns task and timeline reads for the selected contact, activity/task filter
 * projections, clipboard copy feedback, and the contact-level mutations
 * (delete, status, consent, add/remove tag, add/update note). Mutation result
 * presentation and ordering stay in `crm-mutation.ts`; the hook supplies the
 * action, payload, copy and success/finally wiring, reloads and local state
 * adoption. It does not own the selected-contact selection state itself, the
 * directory read/filters, bulk preflight/actions, modal visibility, markup,
 * authorization or persistence.
 */
export function useCrmPanelContactDetail({
  selectedContact,
  setSelectedContact,
  loadContacts,
  loadTags,
}: UseCrmPanelContactDetailOptions) {
  const [tasks, setTasks] = useState<CRMTask[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [activities, setActivities] = useState<CRMActivity[]>([]);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [activityFilter, setActivityFilter] = useState<'all' | 'notes' | 'system'>('all');
  const [taskFilter, setTaskFilter] = useState<'all' | 'open' | 'done'>('all');
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [editingNoteTitle, setEditingNoteTitle] = useState('');
  const [editingNoteDesc, setEditingNoteDesc] = useState('');
  const [newNoteTitle, setNewNoteTitle] = useState('');
  const [newNoteDesc, setNewNoteDesc] = useState('');
  const [isAddingNote, setIsAddingNote] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [newTagInput, setNewTagInput] = useState('');
  const [isAddingTag, setIsAddingTag] = useState(false);
  const newNoteInputRef = useRef<HTMLInputElement>(null);

  const loadTasks = useCallback(async (contactId: string) => {
    setTasksLoading(true);
    try {
      const res = await getCRMTasksForContact(contactId);
      setTasks(res);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load tasks');
    } finally {
      setTasksLoading(false);
    }
  }, []);

  const loadActivities = useCallback(async (contactId: string) => {
    setActivitiesLoading(true);
    try {
      const detail = await getCRMContactDetail(contactId);
      const acts = (detail as { activities?: CRMActivity[] }).activities ?? [];
      setActivities(acts.slice(0, 50));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load timeline');
    } finally {
      setActivitiesLoading(false);
    }
  }, []);

  const filteredActivities = useMemo(() => {
    if (activityFilter === 'notes') {
      return activities.filter((a) => a.type === 'note');
    }
    if (activityFilter === 'system') {
      return activities.filter((a) => a.type !== 'note');
    }
    return activities;
  }, [activities, activityFilter]);

  const notesCount = useMemo(
    () => activities.filter((a) => a.type === 'note').length,
    [activities]
  );

  const systemCount = useMemo(
    () => activities.filter((a) => a.type !== 'note').length,
    [activities]
  );

  const filteredTasks = useMemo(() => {
    if (taskFilter === 'open') return tasks.filter((t) => t.status !== 'done');
    if (taskFilter === 'done') return tasks.filter((t) => t.status === 'done');
    return tasks;
  }, [tasks, taskFilter]);

  useEffect(() => {
    if (selectedContact) {
      loadTasks(selectedContact.id);
      loadActivities(selectedContact.id);
    } else {
      setTasks([]);
      setActivities([]);
    }
  }, [selectedContact, loadTasks, loadActivities]);

  const handleCopy = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedField(label);
    toast.success(`Copied ${label} to clipboard`);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleDeleteContact = async (id: string) => {
    await runCrmMutation({
      action: () => deleteCRMContact(id),
      successMessage: 'Contact deleted',
      fallbackError: 'Failed to delete contact',
      onSuccessAfterToast: () => {
        loadContacts();
        if (selectedContact?.id === id) setSelectedContact(null);
      },
    });
  };

  const handleSetConsent = async (id: string, consent: ConsentDecision) => {
    await runCrmMutation({
      action: () => setCRMEmailConsent({ contactId: id, doNotEmail: consent }),
      successMessage: 'Consent updated',
      fallbackError: 'Failed to update consent',
      onSuccessAfterToast: () => {
        if (selectedContact && selectedContact.id === id) {
          const nextDoNotEmail = crmContactDoNotEmail(consent);
          setSelectedContact((prev) => (prev ? { ...prev, do_not_email: nextDoNotEmail } : null));
          loadActivities(id);
        }
        loadContacts();
      },
    });
  };

  const handleSetStatus = async (status: CRMContactStatus) => {
    if (!selectedContact) return;
    await runCrmMutation({
      action: () =>
        saveCRMContact(
          buildCrmContactSavePayload(selectedContact, {
            status,
            tags: selectedContact.tags,
          })
        ),
      successMessage: `Status updated to ${status.replace('_', ' ')}`,
      fallbackError: 'Failed to update status',
      onSuccessBeforeToast: (res) => {
        setSelectedContact((prev) =>
          prev
            ? {
                ...prev,
                status,
                updated_at: res.updatedAt || prev.updated_at,
              }
            : null
        );
      },
      onSuccessAfterToast: () => {
        loadContacts();
      },
    });
  };

  const handleAddTag = async (newTag: string) => {
    if (!selectedContact || !newTag.trim()) return;
    const tag = newTag.trim().toLowerCase();
    // Compared lowercased, matching the server schema: pre-normalization rows
    // still hold mixed case, and the save lowercases the whole array — so a
    // case-sensitive check would add a duplicate the server merges away.
    if (selectedContact.tags.some((t) => t.toLowerCase() === tag)) {
      toast.error(`Tag "${tag}" already exists`);
      return;
    }
    const updatedTags = [...selectedContact.tags, tag];
    await runCrmMutation({
      action: () =>
        saveCRMContact(
          buildCrmContactSavePayload(selectedContact, {
            status: selectedContact.status as CRMContactStatus,
            tags: updatedTags,
          })
        ),
      successMessage: `Tag "${tag}" added`,
      fallbackError: 'Failed to add tag',
      onSuccessBeforeToast: (res) => {
        setSelectedContact((prev) =>
          prev
            ? {
                ...prev,
                tags: updatedTags,
                updated_at: res.updatedAt || prev.updated_at,
              }
            : null
        );
        setNewTagInput('');
        setIsAddingTag(false);
      },
      onSuccessAfterToast: () => {
        loadContacts();
        loadTags();
      },
    });
  };

  const handleRemoveTag = async (tagToRemove: string) => {
    if (!selectedContact) return;
    // Case-insensitive like the bulk-remove path on the server, so a legacy
    // mixed-case row is removed when its chip is clicked.
    const updatedTags = selectedContact.tags.filter(
      (t) => t.toLowerCase() !== tagToRemove.toLowerCase()
    );
    await runCrmMutation({
      action: () =>
        saveCRMContact(
          buildCrmContactSavePayload(selectedContact, {
            status: selectedContact.status as CRMContactStatus,
            tags: updatedTags,
          })
        ),
      successMessage: `Tag "${tagToRemove}" removed`,
      fallbackError: 'Failed to remove tag',
      onSuccessBeforeToast: (res) => {
        setSelectedContact((prev) =>
          prev
            ? {
                ...prev,
                tags: updatedTags,
                updated_at: res.updatedAt || prev.updated_at,
              }
            : null
        );
      },
      onSuccessAfterToast: () => {
        loadContacts();
        loadTags();
      },
    });
  };

  const handleAddNote = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedContact || !newNoteTitle.trim()) return;
    setIsAddingNote(true);
    await runCrmMutation({
      action: () =>
        addCRMNote({
          contactId: selectedContact.id,
          title: newNoteTitle.trim(),
          description: newNoteDesc.trim(),
        }),
      successMessage: 'Note added',
      fallbackError: 'Failed to add note',
      onSuccessBeforeToast: () => {
        setNewNoteTitle('');
        setNewNoteDesc('');
        loadActivities(selectedContact.id);
      },
      onFinally: () => setIsAddingNote(false),
    });
  };

  const handleUpdateNote = async (activityId: string) => {
    if (!selectedContact || !editingNoteTitle.trim()) return;
    await runCrmMutation({
      action: () =>
        updateCRMNote({
          activityId,
          title: editingNoteTitle.trim(),
          description: editingNoteDesc.trim(),
        }),
      successMessage: 'Note updated',
      fallbackError: 'Failed to update note',
      onSuccessBeforeToast: () => {
        setEditingNoteId(null);
        setEditingNoteTitle('');
        setEditingNoteDesc('');
        loadActivities(selectedContact.id);
      },
    });
  };

  return {
    tasks,
    tasksLoading,
    loadTasks,
    activities,
    activitiesLoading,
    loadActivities,
    activityFilter,
    setActivityFilter,
    taskFilter,
    setTaskFilter,
    filteredActivities,
    notesCount,
    systemCount,
    filteredTasks,
    editingNoteId,
    setEditingNoteId,
    editingNoteTitle,
    setEditingNoteTitle,
    editingNoteDesc,
    setEditingNoteDesc,
    newNoteTitle,
    setNewNoteTitle,
    newNoteDesc,
    setNewNoteDesc,
    isAddingNote,
    copiedField,
    newTagInput,
    setNewTagInput,
    isAddingTag,
    setIsAddingTag,
    newNoteInputRef,
    handleCopy,
    handleDeleteContact,
    handleSetConsent,
    handleSetStatus,
    handleAddTag,
    handleRemoveTag,
    handleAddNote,
    handleUpdateNote,
  };
}
