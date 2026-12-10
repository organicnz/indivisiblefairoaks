'use client';

import { useCallback, useRef, useState } from 'react';
import { describeSlugConflict } from '@/lib/content';
import type { VisualSection } from '@/lib/visual-sections';
import type { BackendStatus, BackendSummary, VisualSectionOverlayItem } from '@/types/unified';
import { useVisualEditDocumentState } from './useVisualEditDocumentState';
import { useVisualEditSelection } from './useVisualEditSelection';
import type { Shell1 } from './useVisualEditShellContext';

export function useVisualEditShellDocument(shell: Shell1) {
  const { pathname, activeRegionId, documentSlug, renderedPageRegions } = shell;
  const dirtyRef = useRef(false);
  const rootRef = useRef<HTMLElement | null>(null);
  const [sections, setSections] = useState<VisualSection[]>([]);
  const documentState = useVisualEditDocumentState();
  const {
    blocks,
    setBlocks,
    blocksRef,
    contentRow,
    setContentRow,
    pageTitle,
    setPageTitle,
    pageSlug,
    setPageSlug,
    pageFeaturedImage,
    setPageFeaturedImage,
    pageStatus,
    setPageStatus,
    savedBody,
    setSavedBody,
    documentLoadState,
    documentLoadStateRef,
    history,
    setHistory,
    historyRef,
    recoveredDraft,
    setRecoveredDraft,
  } = documentState;
  const documentReadRefusal = useCallback((): string | null => {
    if (documentLoadState === 'idle' || documentLoadState === 'loading') {
      return 'The saved document is still opening. Wait for the editor to finish loading before editing.';
    }
    if (documentLoadState === 'degraded') {
      return 'The saved document could not be read, so the canvas is showing the rendered page. Reload the document before editing or saving.';
    }
    return null;
  }, [documentLoadState]);
  const describeUnsaveableDocument = useCallback((): string | null => {
    const readRefusal = documentReadRefusal();
    if (readRefusal) return readRefusal;
    if (contentRow || activeRegionId) return null;
    let slug = documentSlug;
    if (!slug) {
      slug =
        pathname === '/' || pathname === ''
          ? 'home'
          : pathname
              .replace(/^\//, '')
              .replace(/[^a-z0-9-]/gi, '-')
              .toLowerCase();
    }
    if (!describeSlugConflict(slug)) return null;
    const labels = renderedPageRegions.map((region) => region.label).filter(Boolean);
    return labels.length > 0
      ? `This page’s text is written in code, so page-level edits cannot be saved. Edit one of its copy regions instead: ${labels.join(', ')}. Inline text fields are editable too.`
      : 'This page’s layout is written in code, so page-level edits cannot be saved. Edit its inline text fields directly, or open the DataPoints Matrix (⌘⇧D).';
  }, [
    contentRow,
    activeRegionId,
    documentReadRefusal,
    documentSlug,
    pathname,
    renderedPageRegions,
  ]);
  const refuseDocumentMutationRef = useRef<() => boolean>(() => false);
  const [backendStatus, setBackendStatus] = useState<BackendStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(false);
  const [savingBackend, setSavingBackend] = useState(false);
  const [backendSummary, setBackendSummary] = useState<BackendSummary | null>(null);
  const [enabledSectionKeys, setEnabledSectionKeys] = useState<Set<string>>(new Set());
  const [showSectionBadges, setShowSectionBadges] = useState(true);
  const [showAllSectionBorders, setShowAllSectionBorders] = useState(true);
  const [sectionOverlays, setSectionOverlays] = useState<VisualSectionOverlayItem[]>([]);
  const {
    activeBlockIndex,
    setActiveBlockIndex,
    selectedBlockIds,
    setSelectedBlockIds,
    selectedBlockIndexes,
    selectBlockOnly,
    toggleBlockSelection,
    clearSelection,
  } = useVisualEditSelection(blocks, blocksRef);
  return {
    ...shell,
    dirtyRef,
    rootRef,
    sections,
    setSections,
    documentState,
    blocks,
    setBlocks,
    blocksRef,
    contentRow,
    setContentRow,
    pageTitle,
    setPageTitle,
    pageSlug,
    setPageSlug,
    pageFeaturedImage,
    setPageFeaturedImage,
    pageStatus,
    setPageStatus,
    savedBody,
    setSavedBody,
    documentLoadState,
    documentLoadStateRef,
    history,
    setHistory,
    historyRef,
    recoveredDraft,
    setRecoveredDraft,
    documentReadRefusal,
    describeUnsaveableDocument,
    refuseDocumentMutationRef,
    backendStatus,
    setBackendStatus,
    statusLoading,
    setStatusLoading,
    savingBackend,
    setSavingBackend,
    backendSummary,
    setBackendSummary,
    enabledSectionKeys,
    setEnabledSectionKeys,
    showSectionBadges,
    setShowSectionBadges,
    showAllSectionBorders,
    setShowAllSectionBorders,
    sectionOverlays,
    setSectionOverlays,
    activeBlockIndex,
    setActiveBlockIndex,
    selectedBlockIds,
    setSelectedBlockIds,
    selectedBlockIndexes,
    selectBlockOnly,
    toggleBlockSelection,
    clearSelection,
  };
}

export type Shell2 = ReturnType<typeof useVisualEditShellDocument>;
