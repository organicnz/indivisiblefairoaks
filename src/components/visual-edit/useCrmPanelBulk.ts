'use client';

import { useState } from 'react';
import {
  type CrmMutationResult,
  type RunCrmMutationOptions,
  runCrmMutation,
} from '@/components/visual-edit/crm-mutation';
import { useBulkUpdatePreflight } from '@/hooks/useBulkUpdatePreflight';
import { useClearSelectionOnKeyChange } from '@/hooks/useClearSelectionOnKeyChange';
import { bulkDeleteCRMContacts, bulkUpdateCRMContacts } from '@/lib/actions/crm';
import type { ConsentDecision, CRMContact, CRMContactStatus } from '@/types/unified';

export interface UseCrmPanelBulkOptions {
  selectedContact: CRMContact | null;
  clearSelectedContact: () => void;
  loadContacts: () => void;
  loadTags: () => void;
  contactFilterKey: string;
}

/**
 * Bulk-selection state and actions for the CRM panel.
 *
 * Owns the selected-contact id set, the page-independent filter-key selection
 * clearing, bulk tag/district inputs, the shared preflight plan and every bulk
 * write (status, consent, add tag, district, delete) with its action, copy,
 * reload and finally wiring. Result presentation and ordering stay in
 * `crm-mutation.ts`; preflight fetching stays in `useBulkUpdatePreflight`. It
 * does not own the directory read, selected-contact detail state, modal
 * visibility, markup, authorization or persistence.
 */
export function useCrmPanelBulk({
  selectedContact,
  clearSelectedContact,
  loadContacts,
  loadTags,
  contactFilterKey,
}: UseCrmPanelBulkOptions) {
  const [selectedContactIds, setSelectedContactIds] = useState<Set<string>>(new Set());
  const bulkPreflight = useBulkUpdatePreflight();
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);
  const [bulkTagInput, setBulkTagInput] = useState('');
  const [bulkDistrictInput, setBulkDistrictInput] = useState('');

  useClearSelectionOnKeyChange(contactFilterKey, setSelectedContactIds);

  const runBulkMutation = async <T extends CrmMutationResult>(
    options: Omit<RunCrmMutationOptions<T>, 'onFinally'>
  ) => {
    setIsBulkUpdating(true);
    await runCrmMutation({ ...options, onFinally: () => setIsBulkUpdating(false) });
  };

  const handleBulkStatus = async (
    status: CRMContactStatus,
    contactIds: string[] = Array.from(selectedContactIds)
  ) => {
    if (contactIds.length === 0) return;
    await runBulkMutation({
      action: () =>
        bulkUpdateCRMContacts({
          contactIds,
          status,
        }),
      successMessage: (res) =>
        res.updatedCount === undefined
          ? 'Updated the selected constituents'
          : `Updated status for ${res.updatedCount} constituents`,
      fallbackError: 'Failed to update status',
      onSuccessAfterToast: () => {
        setSelectedContactIds(new Set());
        loadContacts();
      },
    });
  };

  const handleBulkConsent = async (
    consent: ConsentDecision,
    contactIds: string[] = Array.from(selectedContactIds)
  ) => {
    if (contactIds.length === 0) return;
    await runBulkMutation({
      action: () =>
        bulkUpdateCRMContacts({
          contactIds,
          consent,
        }),
      successMessage: (res) =>
        res.updatedCount === undefined
          ? 'Updated consent for the selected constituents'
          : `Updated consent for ${res.updatedCount} constituents`,
      fallbackError: 'Failed to update consent',
      onSuccessAfterToast: () => {
        setSelectedContactIds(new Set());
        loadContacts();
      },
    });
  };

  const handleBulkAddTag = async (
    tagInput: string = bulkTagInput,
    contactIds: string[] = Array.from(selectedContactIds)
  ) => {
    const tag = tagInput.trim().toLowerCase();
    if (contactIds.length === 0 || !tag) return;
    await runBulkMutation({
      action: () =>
        bulkUpdateCRMContacts({
          contactIds,
          addTags: [tag],
        }),
      successMessage: (res) =>
        res.updatedCount === undefined
          ? `Added tag #${tag} to the selected constituents`
          : `Added tag #${tag} to ${res.updatedCount} constituents`,
      fallbackError: 'Failed to add tag',
      onSuccessAfterToast: () => {
        setBulkTagInput('');
        setSelectedContactIds(new Set());
        loadContacts();
        loadTags();
      },
    });
  };

  const handleBulkDistrict = async (
    districtInput: string = bulkDistrictInput,
    contactIds: string[] = Array.from(selectedContactIds)
  ) => {
    const district = districtInput.trim().toUpperCase();
    if (contactIds.length === 0 || !district) return;
    await runBulkMutation({
      action: () =>
        bulkUpdateCRMContacts({
          contactIds,
          district,
        }),
      successMessage: (res) =>
        res.updatedCount === undefined
          ? `Assigned district ${district} to the selected constituents`
          : `Assigned district ${district} to ${res.updatedCount} constituents`,
      fallbackError: 'Failed to assign district',
      onSuccessAfterToast: () => {
        setBulkDistrictInput('');
        setSelectedContactIds(new Set());
        loadContacts();
      },
    });
  };

  const beginBulkStatus = (status: CRMContactStatus) => {
    void bulkPreflight.begin({
      contactIds: Array.from(selectedContactIds),
      field: 'status',
      value: status,
    });
  };

  const beginBulkConsent = (consent: ConsentDecision) => {
    void bulkPreflight.begin({
      contactIds: Array.from(selectedContactIds),
      field: 'consent',
      value: consent,
    });
  };

  const beginBulkTag = () => {
    const tag = bulkTagInput.trim().toLowerCase();
    if (!tag) return;
    void bulkPreflight.begin({
      contactIds: Array.from(selectedContactIds),
      field: 'tags',
      value: tag,
    });
  };

  const beginBulkDistrict = () => {
    const district = bulkDistrictInput.trim().toUpperCase();
    if (!district) return;
    void bulkPreflight.begin({
      contactIds: Array.from(selectedContactIds),
      field: 'district',
      value: district,
    });
  };

  const confirmBulkPreflight = () => {
    const plan = bulkPreflight.plan;
    if (!plan) return;
    bulkPreflight.close();
    if (plan.field === 'status') {
      void handleBulkStatus(plan.value as CRMContactStatus, plan.contactIds);
    } else if (plan.field === 'consent') {
      void handleBulkConsent(plan.value as ConsentDecision, plan.contactIds);
    } else if (plan.field === 'tags') {
      void handleBulkAddTag(plan.value, plan.contactIds);
    } else {
      void handleBulkDistrict(plan.value, plan.contactIds);
    }
  };

  const handleBulkDelete = async () => {
    if (selectedContactIds.size === 0) return;
    const ids = Array.from(selectedContactIds);
    await runBulkMutation({
      action: () => bulkDeleteCRMContacts(ids),
      successMessage: (res) =>
        res.deletedCount === undefined
          ? 'Deleted the selected constituents'
          : `Deleted ${res.deletedCount} constituents`,
      fallbackError: 'Failed to delete constituents',
      onSuccessAfterToast: () => {
        if (selectedContact && ids.includes(selectedContact.id)) {
          clearSelectedContact();
        }
        setSelectedContactIds(new Set());
        loadContacts();
        loadTags();
      },
    });
  };

  return {
    selectedContactIds,
    setSelectedContactIds,
    bulkPreflight,
    isBulkUpdating,
    bulkTagInput,
    setBulkTagInput,
    bulkDistrictInput,
    setBulkDistrictInput,
    beginBulkStatus,
    beginBulkConsent,
    beginBulkTag,
    beginBulkDistrict,
    confirmBulkPreflight,
    handleBulkDelete,
  };
}
