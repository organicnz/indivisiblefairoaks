'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  exportCRMContacts,
  getCRMContacts,
  getCRMExistingTags,
  getCRMSegments,
} from '@/lib/actions/crm';
import type { ConsentFilter, CRMContact, CRMSegment } from '@/types/unified';
import {
  applyCrmPanelSegment,
  buildCrmPanelContactQueryArgs,
  CRM_CONTACT_PAGE_SIZE,
  type CrmPanelAppliedSegment,
  type CrmPanelContactFilterState,
  crmPanelContactFilterKey,
  crmPanelHasActiveFilters,
} from './crm-panel-query';

export interface UseCrmPanelDirectoryOptions {
  isOpen: boolean;
  clearSelectedContact: () => void;
}

/**
 * Directory data and filter actions for the visual editor's CRM panel.
 *
 * Owns the contact list read and pagination, the shared query args used by the
 * read and CSV export, segment/tag metadata loading, filter reset/change actions
 * (each filter change returns to page 1), applied-segment replacement and the
 * CSV download flow with its toast branches. It does not own selected-contact
 * detail, bulk preflight/actions, modal visibility, tab state, the rendered
 * markup, CRM actions, authorization or persistence.
 */
export function useCrmPanelDirectory({
  isOpen,
  clearSelectedContact,
}: UseCrmPanelDirectoryOptions) {
  const [contacts, setContacts] = useState<CRMContact[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [consentFilter, setConsentFilter] = useState<ConsentFilter>('all');
  const [statusFilter, setStatusFilter] = useState<CRMContact['status'] | 'all'>('all');
  const [isExporting, setIsExporting] = useState(false);
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [districtFilter, setDistrictFilter] = useState<string>('');
  /*
   * A segment applied as a full replacement, like the admin directory. The
   * single-value dropdowns cannot hold a multi-valued dimension, so the
   * segment's lists ride the `*List` action params while applied and the
   * dropdowns reset to neutral — a dropdown left set would intersect with the
   * segment and show a set neither control describes.
   */
  const [appliedSegment, setAppliedSegment] = useState<CrmPanelAppliedSegment | null>(null);
  const [segments, setSegments] = useState<CRMSegment[]>([]);
  const [showSegments, setShowSegments] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const filterState = useMemo<CrmPanelContactFilterState>(
    () => ({
      searchQuery,
      consentFilter,
      statusFilter,
      selectedTag,
      districtFilter,
      appliedSegment,
    }),
    [searchQuery, consentFilter, statusFilter, selectedTag, districtFilter, appliedSegment]
  );

  const hasActiveFilters = crmPanelHasActiveFilters(filterState);

  const handleResetFilters = () => {
    setSearchQuery('');
    setStatusFilter('all');
    setConsentFilter('all');
    setSelectedTag('');
    setDistrictFilter('');
    setAppliedSegment(null);
    setPage(1);
  };

  // Shared by the directory read and CSV export; query rules live in crm-panel-query.ts.
  const contactQueryArgs = useCallback(
    () => buildCrmPanelContactQueryArgs(filterState),
    [filterState]
  );

  // The read args identify the visible set; page is added only by loadContacts.
  const contactFilterKey = crmPanelContactFilterKey(filterState);

  const loadContacts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await getCRMContacts({
        ...contactQueryArgs(),
        page,
        pageSize: CRM_CONTACT_PAGE_SIZE,
      });
      setContacts(res.contacts);
      setTotalCount(res.totalCount);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load contacts');
    } finally {
      setLoading(false);
    }
  }, [contactQueryArgs, page]);

  const handleExportCSV = async () => {
    if (totalCount === 0) {
      toast.error('No constituents to export');
      return;
    }
    setIsExporting(true);
    try {
      const res = await exportCRMContacts(contactQueryArgs());
      if (res.error || !res.csv) {
        toast.error(res.error || 'Failed to export CSV');
        return;
      }
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `indivisible-crm-constituents-${new Date().toISOString().split('T')[0]}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      if (res.truncated) {
        toast.info(`Exported ${res.count} of ${res.matchedCount} constituents (file capped)`);
      } else {
        toast.success(`Exported ${res.count} constituents to CSV`);
      }
      if (res.warning) toast.warning(res.warning);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Export failed');
    } finally {
      setIsExporting(false);
    }
  };

  const loadSegments = useCallback(async () => {
    try {
      const res = await getCRMSegments();
      setSegments(res.segments);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load segments');
    }
  }, []);

  const loadTags = useCallback(async () => {
    try {
      const res = await getCRMExistingTags();
      setAvailableTags(res.tags);
    } catch {
      // Non-fatal if tag metadata fails to load
    }
  }, []);

  useEffect(() => {
    loadContacts();
  }, [loadContacts]);

  useEffect(() => {
    if (isOpen) {
      loadSegments();
      loadTags();
    }
  }, [isOpen, loadSegments, loadTags]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    setPage(1);
  };

  const handleConsentChange = (value: ConsentFilter) => {
    setConsentFilter(value);
    setPage(1);
  };

  const handleStatusChange = (value: CRMContact['status'] | 'all') => {
    setStatusFilter(value);
    setPage(1);
  };

  const handleTagChange = (value: string) => {
    setSelectedTag(value);
    setPage(1);
  };

  const handleDistrictChange = (value: string) => {
    setDistrictFilter(value);
    setPage(1);
  };

  const handleApplySegment = (segment: CRMSegment) => {
    const application = applyCrmPanelSegment(segment);
    setSearchQuery(application.searchQuery);
    setConsentFilter(application.consentFilter);
    setStatusFilter('all');
    setSelectedTag('');
    setDistrictFilter('');
    clearSelectedContact();
    setAppliedSegment(application.appliedSegment);
    setPage(1);
    setShowSegments(false);
    toast.info(application.message);
  };

  const handleClearSegment = () => {
    setAppliedSegment(null);
    setPage(1);
  };

  return {
    contacts,
    loading,
    searchQuery,
    page,
    totalCount,
    consentFilter,
    statusFilter,
    isExporting,
    availableTags,
    selectedTag,
    districtFilter,
    appliedSegment,
    segments,
    showSegments,
    setShowSegments,
    searchInputRef,
    hasActiveFilters,
    contactFilterKey,
    loadContacts,
    loadSegments,
    loadTags,
    handleExportCSV,
    handleResetFilters,
    handleSearchChange,
    handleConsentChange,
    handleStatusChange,
    handleTagChange,
    handleDistrictChange,
    handleApplySegment,
    handleClearSegment,
    setPage,
  };
}
