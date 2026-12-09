'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useInlineRegion } from '@/components/editor';
import type { InlineFormatCommand } from '@/components/editor/inline-commands';
import { useThemeMode } from '@/components/layout/theme-store';
import { useEditContext } from '@/components/layout/useEditContext';
import { useVisualEditMode } from '@/components/layout/visual-edit-store';
import { focusEditorFallback } from '@/components/ui/focusable';
import type { ContentRevision } from '@/lib/actions/content';
import { type Block, serializeBlocks } from '@/lib/blocks';
import { describeSlugConflict } from '@/lib/content';
import { clearDraft } from '@/lib/draft-recovery';
import { applyVisualEditRail } from '@/lib/visual-edit-layout';
import { highlightPageSection } from '@/lib/visual-edit-mode';
import { syncRegionParamInUrl } from '@/lib/visual-edit-url';
import { canMoveSection, type VisualSection } from '@/lib/visual-sections';
import type {
  BackendStatus,
  BackendSummary,
  MediaTarget,
  VisualSectionOverlayItem,
} from '@/types/unified';
import { buildVisualComposerProps } from './buildVisualComposerProps';
import type { SectionMutationScope } from './section-mutation-scope';
import { useBeforeUnloadWarning } from './useBeforeUnloadWarning';
import { useBlockDrag } from './useBlockDrag';
import { useComposerPagePreview } from './useComposerPagePreview';
import { useInlineEditCommit } from './useInlineEditCommit';
import { useVisualEditAutosave } from './useVisualEditAutosave';
import { useVisualEditContentWriter } from './useVisualEditBackend';
import {
  useVisualEditBlockAuthoring,
  useVisualEditDocumentSave,
} from './useVisualEditBlockAuthoring';
import { useVisualEditCanvasInteractions } from './useVisualEditCanvasInteractions';
import { useVisualEditChrome } from './useVisualEditChrome';
import { useVisualEditComposer, type VisualEditComposerPreview } from './useVisualEditComposer';
import { useVisualEditContextMenu } from './useVisualEditContextMenu';
import { useVisualEditCopyRegionWriter } from './useVisualEditCopyRegionWriter';
import { useVisualEditDataPoints } from './useVisualEditDataPoints';
import { useVisualEditDialogState } from './useVisualEditDialogState';
import { useVisualEditDocumentJson } from './useVisualEditDocumentJson';
import { useVisualEditDocumentLoad } from './useVisualEditDocumentLoad';
import { useVisualEditDocumentState } from './useVisualEditDocumentState';
import { useVisualEditEditorEvents } from './useVisualEditEditorEvents';
import { useVisualEditHistory, useVisualEditPageImport } from './useVisualEditHistory';
import { useVisualEditImageEditing } from './useVisualEditImageEditing';
import { useVisualEditKeyboardShortcuts } from './useVisualEditKeyboardShortcuts';
import { useVisualEditLinkController } from './useVisualEditLinkController';
import { useVisualEditLoadLifecycle } from './useVisualEditLoadLifecycle';
import { useVisualEditLocate } from './useVisualEditLocate';
import { useVisualEditMediaSelection } from './useVisualEditMediaSelection';
import { useVisualEditNavigationActions } from './useVisualEditNavigationActions';
import { useVisualEditPageDialogs } from './useVisualEditPageDialogs';
import { useVisualEditPageRegions } from './useVisualEditPageRegions';
import { useVisualEditPersistDocument } from './useVisualEditPersistDocument';
import { useVisualEditPublication } from './useVisualEditPublication';
import {
  useVisualEditSectionOverlays,
  useVisualEditSectionPairing,
} from './useVisualEditSectionModel';
import {
  useVisualEditBlockReorder,
  useVisualEditSectionDeletion,
  useVisualEditSectionMove,
  useVisualEditSectionTransforms,
} from './useVisualEditSectionMutations';
import { useVisualEditSelection } from './useVisualEditSelection';
import { useVisualEditViewport } from './useVisualEditViewport';
import { getStylesClipboard } from './VisualComposerInspector';
import type { ModifiedBlockItem } from './VisualDiffModal';
import { BLOCK_TYPE_OPTIONS } from './visual-edit-block-types';
import { buildModifiedBlocks } from './visual-edit-modified-blocks';
import { VISUAL_EDIT_ROOT_ATTR } from './visual-edit-root-attr';
import type { ImageEditSession, InlineEditSession } from './visual-edit-types';

export type { ImageEditSession, InlineEditSession, LinkModalRequest } from './visual-edit-types';

import type { VisualEditDocumentLoadApi } from './useVisualEditDocumentLoad';
import type { VisualEditComposerScope } from './visual-edit-composer-scope';

/**
 * Fixed-order wiring layers for the visual-edit shell. Each layer receives the
 * values the previous layers produced, declares its own, and returns the
 * combined set. No product JSX lives here.
 */

function useVisualEditShellLayer0() {
  const router = useRouter();
  const rawPathname = usePathname();
  const pathname = rawPathname ?? '/';
  const isComposerWorkspace = pathname.startsWith('/compose/');
  const { enabled, toggle } = useVisualEditMode(pathname);
  const { isAdmin, target } = useEditContext(pathname);
  const { mode: themeMode, effective: effectiveTheme, cycle: cycleTheme } = useThemeMode();

  const {
    activeRegionId,
    setActiveRegionId,
    pageRegions,
    documentSlug,
    activeRegion,
    renderedPageRegions,
    activateRegion,
  } = useVisualEditPageRegions({ pathname, enabled, isAdmin });
  return {
    router,
    rawPathname,
    pathname,
    isComposerWorkspace,
    enabled,
    toggle,
    isAdmin,
    target,
    themeMode,
    effectiveTheme,
    cycleTheme,
    activeRegionId,
    setActiveRegionId,
    pageRegions,
    documentSlug,
    activeRegion,
    renderedPageRegions,
    activateRegion,
  };
}

type Shell1 = ReturnType<typeof useVisualEditShellLayer0>;
function useVisualEditShellLayer1(shell: Shell1) {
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

type Shell2 = ReturnType<typeof useVisualEditShellLayer1>;
function useVisualEditShellLayer2(shell: Shell2) {
  const { pathname, sections, blocks, blocksRef, selectedBlockIds } = shell;
  const selectedBlockIdsRef = useRef<Set<string>>(new Set());
  selectedBlockIdsRef.current = selectedBlockIds;

  const commitBlocksRef = useRef<(next: Block[], coalesceKey?: string | null) => void>(() => {});
  blocksRef.current = blocks;

  const sectionsRef = useRef<VisualSection[]>([]);
  sectionsRef.current = sections;

  const [sidebarActiveTab, setSidebarActiveTab] = useState<
    'composer' | 'blocks' | 'library' | undefined
  >(undefined);

  const dialogState = useVisualEditDialogState(pathname);
  const {
    settingsOpen: isSettingsOpen,
    setSettingsOpen: setIsSettingsOpen,
    previewTab,
    setPreviewTab,
    mediaOpen: mediaModalOpen,
    setMediaOpen: setMediaModalOpen,
    mediaTarget,
    setMediaTarget,
    revisionsOpen: isRevisionsOpen,
    setRevisionsOpen: setIsRevisionsOpen,
    revisionsContentId,
    setRevisionsContentId,
    crmOpen: isCRMPanelOpen,
    setCrmOpen: setIsCRMPanelOpen,
    crmTab,
    openCrmWithTab,
    shortcutsOpen: isShortcutsOpen,
    setShortcutsOpen: setIsShortcutsOpen,
    diagnosticsOpen: isDiagnosticsModalOpen,
    setDiagnosticsOpen: setIsDiagnosticsModalOpen,
    commandPaletteOpen: isCommandPaletteOpen,
    setCommandPaletteOpen: setIsCommandPaletteOpen,
    dataPointDrawerOpen: isDataPointDrawerOpen,
    setDataPointDrawerOpen: setIsDataPointDrawerOpen,
    a11yOpen: isA11yAuditorOpen,
    setA11yOpen: setIsA11yAuditorOpen,
    diffOpen: isDiffModalOpen,
    setDiffOpen: setIsDiffModalOpen,
    blockLibraryOpen: isBlockLibraryOpen,
    setBlockLibraryOpen: setIsBlockLibraryOpen,
    libraryTargetIndex,
    setLibraryTargetIndex,
    pageNavigatorOpen: isPageNavigatorOpen,
    setPageNavigatorOpen,
    deleteConfirmIndexes,
    setDeleteConfirmIndexes,
    reorderConfirm,
    setReorderConfirm,
    pendingRegionSwitch,
    setPendingRegionSwitch,
    pendingRouteChange,
    setPendingRouteChange,
    reloadAfterComposerClose,
    setReloadAfterComposerClose,
  } = dialogState;
  const [revisions, setRevisions] = useState<ContentRevision[]>([]);
  const [revisionsLoading, setRevisionsLoading] = useState(false);
  const [showHealthDetails, setShowHealthDetails] = useState(false);
  const { dockCollapsed, setDockCollapsed, showInspector, toggleDockCollapsed, toggleInspector } =
    useVisualEditChrome();
  return {
    ...shell,
    selectedBlockIdsRef,
    commitBlocksRef,
    sectionsRef,
    sidebarActiveTab,
    setSidebarActiveTab,
    dialogState,
    isSettingsOpen,
    setIsSettingsOpen,
    previewTab,
    setPreviewTab,
    mediaModalOpen,
    setMediaModalOpen,
    mediaTarget,
    setMediaTarget,
    isRevisionsOpen,
    setIsRevisionsOpen,
    revisionsContentId,
    setRevisionsContentId,
    isCRMPanelOpen,
    setIsCRMPanelOpen,
    crmTab,
    openCrmWithTab,
    isShortcutsOpen,
    setIsShortcutsOpen,
    isDiagnosticsModalOpen,
    setIsDiagnosticsModalOpen,
    isCommandPaletteOpen,
    setIsCommandPaletteOpen,
    isDataPointDrawerOpen,
    setIsDataPointDrawerOpen,
    isA11yAuditorOpen,
    setIsA11yAuditorOpen,
    isDiffModalOpen,
    setIsDiffModalOpen,
    isBlockLibraryOpen,
    setIsBlockLibraryOpen,
    libraryTargetIndex,
    setLibraryTargetIndex,
    isPageNavigatorOpen,
    setPageNavigatorOpen,
    deleteConfirmIndexes,
    setDeleteConfirmIndexes,
    reorderConfirm,
    setReorderConfirm,
    pendingRegionSwitch,
    setPendingRegionSwitch,
    pendingRouteChange,
    setPendingRouteChange,
    reloadAfterComposerClose,
    setReloadAfterComposerClose,
    revisions,
    setRevisions,
    revisionsLoading,
    setRevisionsLoading,
    showHealthDetails,
    setShowHealthDetails,
    dockCollapsed,
    setDockCollapsed,
    showInspector,
    toggleDockCollapsed,
    toggleInspector,
  };
}

type Shell3 = ReturnType<typeof useVisualEditShellLayer2>;
function useVisualEditShellLayer3a(shell: Shell3) {
  const {
    enabled,
    isAdmin,
    blocks,
    setBlocks,
    blocksRef,
    describeUnsaveableDocument,
    refuseDocumentMutationRef,
    setActiveBlockIndex,
    selectedBlockIndexes,
    selectBlockOnly,
    commitBlocksRef,
    setSidebarActiveTab,
    setDockCollapsed,
  } = shell;
  const composerPreviewRef = useRef<VisualEditComposerPreview>({
    apply: () => {},
    commit: () => {},
  });
  const composer = useVisualEditComposer({
    document: {
      blocks,
      blocksRef,
      selectedIndexes: selectedBlockIndexes,
      setActiveBlock: setActiveBlockIndex,
      selectOnly: selectBlockOnly,
      setBlocks,
      commitBlocks: (next, key) => commitBlocksRef.current(next, key),
      refusal: describeUnsaveableDocument,
      refuseMutation: () => refuseDocumentMutationRef.current(),
    },
    chrome: {
      setDockCollapsed,
      setSidebarTab: setSidebarActiveTab,
    },
    preview: composerPreviewRef,
    active: enabled && isAdmin,
  });
  const isVisualComposerOpen = composer.open;
  const vcBlockIndex = composer.blockIndex;
  const vcSelectedBlockIds = composer.selectedIds;
  const vcSelectedBlockIndexes = composer.selectedIndexes;
  const vcSelectedTargets = composer.selectedTargets;
  const vcTakenAnchorIds = composer.takenAnchorIds;
  const openVisualComposer = composer.openComposer;
  const closeVisualComposer = composer.close;
  const requestComposerClose = composer.requestClose;
  const navigateComposerBlock = composer.navigate;

  const [inlineSession, setInlineSession] = useState<InlineEditSession | null>(null);
  const inlineSessionRef = useRef<InlineEditSession | null>(null);
  inlineSessionRef.current = inlineSession;
  const inlineRegion = useInlineRegion({ element: inlineSession?.element ?? null });
  const [inlineCounts, setInlineCounts] = useState<{ chars: number; words: number }>({
    chars: 0,
    words: 0,
  });
  const [imageSession, setImageSession] = useState<ImageEditSession | null>(null);
  const imageSessionRef = useRef<ImageEditSession | null>(null);
  imageSessionRef.current = imageSession;
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const imageFileInputRef = useRef<HTMLInputElement>(null);
  const [altTextModal, setAltTextModal] = useState<{
    session: ImageEditSession;
    value: string;
    previousAlt: string;
  } | null>(null);
  const [isSavingAlt, setIsSavingAlt] = useState(false);
  const refuseDocumentMutation = useCallback((): boolean => {
    const refusal = describeUnsaveableDocument();
    if (refusal) {
      toast.error(refusal);
      return true;
    }
    if (inlineSessionRef.current) {
      toast.info('Save or cancel the inline text edit before changing the page.');
      return true;
    }
    if (imageSessionRef.current) {
      toast.info('Save or cancel the image edit before changing the page.');
      return true;
    }
    return false;
  }, [describeUnsaveableDocument]);
  refuseDocumentMutationRef.current = refuseDocumentMutation;

  return {
    ...shell,
    refuseDocumentMutation,
    composerPreviewRef,
    composer,
    isVisualComposerOpen,
    vcBlockIndex,
    vcSelectedBlockIds,
    vcSelectedBlockIndexes,
    vcSelectedTargets,
    vcTakenAnchorIds,
    openVisualComposer,
    closeVisualComposer,
    requestComposerClose,
    navigateComposerBlock,
    inlineSession,
    setInlineSession,
    inlineSessionRef,
    inlineRegion,
    inlineCounts,
    setInlineCounts,
    imageSession,
    setImageSession,
    imageSessionRef,
    isUploadingImage,
    setIsUploadingImage,
    imageFileInputRef,
    altTextModal,
    setAltTextModal,
    isSavingAlt,
    setIsSavingAlt,
  };
}

type Shell3a = ReturnType<typeof useVisualEditShellLayer3a>;

function useVisualEditShellLayer3b(shell: Shell3a) {
  const {
    pathname,
    enabled,
    isAdmin,
    isComposerWorkspace,
    documentLoadState,
    describeUnsaveableDocument,
    setLibraryTargetIndex,
    setDockCollapsed,
    setSidebarActiveTab,
    dockCollapsed,
    sidebarActiveTab,
    blocks,
    vcBlockIndex,
    isVisualComposerOpen,
    inlineSession,
    imageSession,
    inlineSessionRef,
    imageSessionRef,
    composer,
  } = shell;

  const {
    contextMenu,
    contextMenuPosition,
    contextMenuRef,
    openContextMenu,
    closeContextMenu,
    handleContextMenuKeyDown,
  } = useVisualEditContextMenu({ documentLoadState, describeUnsaveableDocument });
  const { viewportMode, deviceOrientation, setViewportMode, handleRotateOrientation } =
    useVisualEditViewport(enabled, isAdmin);
  const [hasCopiedStyles, setHasCopiedStyles] = useState<boolean>(() =>
    Boolean(getStylesClipboard())
  );
  const refuseOpenDraftReplacement = useCallback((): boolean => {
    if (inlineSessionRef.current) {
      toast.info('Save or cancel the inline text edit before reloading the document.');
      return true;
    }
    if (imageSessionRef.current) {
      toast.info('Save or cancel the image edit before reloading the document.');
      return true;
    }
    if (composer.isOpen()) {
      toast.info('Close the composer before reloading or replacing the document.');
      return true;
    }
    return false;
  }, [composer.isOpen]);
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const handleOpenBlockLibrary = useCallback(
    (insertAfterIndex: number | null) => {
      setLibraryTargetIndex(insertAfterIndex);
      setDockCollapsed(false);
      setSidebarActiveTab('library');
    },
    [setDockCollapsed, setLibraryTargetIndex]
  );
  const isComposerActiveForRail =
    isVisualComposerOpen && vcBlockIndex !== null && Boolean(blocks[vcBlockIndex]);
  const sidebarCollapsedForRail =
    dockCollapsed && !isComposerActiveForRail && !inlineSession && !imageSession;
  const sidebarWideForRail =
    !sidebarCollapsedForRail &&
    (isComposerActiveForRail || sidebarActiveTab === 'composer' || sidebarActiveTab === 'library');
  const railMode = sidebarCollapsedForRail ? 'collapsed' : sidebarWideForRail ? 'wide' : 'expanded';
  useEffect(() => {
    if (!enabled || !isAdmin || !isComposerWorkspace) {
      applyVisualEditRail(null);
      return;
    }
    applyVisualEditRail(railMode);
    return () => applyVisualEditRail(null);
  }, [enabled, isAdmin, isComposerWorkspace, railMode]);
  const titleId = useId();
  return {
    ...shell,
    contextMenu,
    contextMenuPosition,
    contextMenuRef,
    openContextMenu,
    closeContextMenu,
    handleContextMenuKeyDown,
    viewportMode,
    deviceOrientation,
    setViewportMode,
    handleRotateOrientation,
    hasCopiedStyles,
    setHasCopiedStyles,
    refuseOpenDraftReplacement,
    pathnameRef,
    handleOpenBlockLibrary,
    isComposerActiveForRail,
    sidebarCollapsedForRail,
    sidebarWideForRail,
    railMode,
    titleId,
  };
}
type Shell4 = ReturnType<typeof useVisualEditShellLayer3b>;
function useVisualEditShellLayer4(shell: Shell4) {
  const {
    pathname,
    enabled,
    isAdmin,
    activeRegionId,
    rootRef,
    sections,
    setSections,
    blocks,
    blocksRef,
    contentRow,
    pageTitle,
    pageSlug,
    documentLoadStateRef,
    documentReadRefusal,
    refuseDocumentMutation,
    enabledSectionKeys,
    setEnabledSectionKeys,
    sectionOverlays,
    setSectionOverlays,
    selectBlockOnly,
    commitBlocksRef,
    composerPreviewRef,
    vcBlockIndex,
  } = shell;
  const slugId = useId();
  const featuredImageId = useId();

  const {
    copyBlock: handleCopyBlockJson,
    pasteBlock: handlePasteBlockJson,
    exportPage: handleExportPageJson,
  } = useVisualEditDocumentJson({
    blocks,
    blocksRef,
    contentRow,
    pageTitle,
    pageSlug,
    pathname,
    composerBlockIndex: vcBlockIndex,
    documentReadRefusal,
    refuseDocumentMutation,
    commitBlocks: (next) => commitBlocksRef.current(next),
  });
  const draftScope = contentRow
    ? String(contentRow.id)
    : activeRegionId
      ? `region:${activeRegionId}`
      : `path:${pathname}`;
  const { findEffectiveVisualEditRoot, locate } = useVisualEditLocate(
    rootRef,
    activeRegionId,
    sections
  );
  const loadContentDataRef = useRef<VisualEditDocumentLoadApi | null>(null);
  const { refreshSections } = useVisualEditSectionPairing({
    enabled,
    isAdmin,
    rootRef,
    blocksRef,
    pathname,
    activeRegionId,
    documentLoadStateRef,
    findRoot: findEffectiveVisualEditRoot,
    isWaitingForRegion: () => loadContentDataRef.current?.isWaitingForRegion() ?? false,
    reload: () => {
      void loadContentDataRef.current?.load();
    },
    sections,
    setSections,
    blocks,
    enabledSectionKeys,
    setEnabledSectionKeys,
  });
  const { jumpTo, revealBlock, toggleSectionFrame } = useVisualEditSectionOverlays({
    enabled,
    isAdmin,
    sections,
    enabledSectionKeys,
    locate,
    onRevealSelect: selectBlockOnly,
    setEnabledSectionKeys,
    sectionOverlays,
    setSectionOverlays,
  });
  const { applyDraft: applyComposerDraft, commitDraft: commitComposerDraft } =
    useComposerPagePreview({
      resolveElement: locate,
      blockAt: (index) => blocksRef.current[index] ?? null,
    });
  composerPreviewRef.current = { apply: applyComposerDraft, commit: commitComposerDraft };
  useEffect(() => {
    if (!enabled || !isAdmin) applyComposerDraft(null);
  }, [enabled, isAdmin, applyComposerDraft]);
  const autosaveFailureSetterRef = useRef<
    ((failure: { scope: string; snapshot: string } | null) => void) | null
  >(null);
  const setAutosaveFailureDeferred = useCallback(
    (failure: { scope: string; snapshot: string } | null) => {
      autosaveFailureSetterRef.current?.(failure);
    },
    []
  );
  return {
    ...shell,
    loadContentDataRef,
    slugId,
    featuredImageId,
    handleCopyBlockJson,
    handlePasteBlockJson,
    handleExportPageJson,
    draftScope,
    findEffectiveVisualEditRoot,
    locate,
    refreshSections,
    jumpTo,
    revealBlock,
    toggleSectionFrame,
    applyComposerDraft,
    commitComposerDraft,
    autosaveFailureSetterRef,
    setAutosaveFailureDeferred,
  };
}

type Shell5 = ReturnType<typeof useVisualEditShellLayer4>;
function useVisualEditShellLayer5(shell: Shell5) {
  const {
    router,
    pathname,
    enabled,
    isAdmin,
    target,
    activeRegionId,
    setActiveRegionId,
    pageRegions,
    documentSlug,
    activeRegion,
    dirtyRef,
    rootRef,
    documentState,
    blocks,
    describeUnsaveableDocument,
    setBackendStatus,
    setStatusLoading,
    setSavingBackend,
    setBackendSummary,
    setActiveBlockIndex,
    setSelectedBlockIds,
    selectedBlockIdsRef,
    setIsSettingsOpen,
    setIsRevisionsOpen,
    setRevisionsContentId,
    setPendingRegionSwitch,
    setPendingRouteChange,
    reloadAfterComposerClose,
    setReloadAfterComposerClose,
    setRevisions,
    composer,
    isVisualComposerOpen,
    requestComposerClose,
    refuseOpenDraftReplacement,
    pathnameRef,
    findEffectiveVisualEditRoot,
    setAutosaveFailureDeferred,
    loadContentDataRef,
  } = shell;
  const loadContentData = useVisualEditDocumentLoad({
    identity: { pathname, activeRegionId, pageRegions, documentSlug, activeRegion, target },
    state: {
      document: documentState,
      selection: {
        setSelectedBlockIds,
        setActiveBlockIndex,
        readSelectedIds: () => selectedBlockIdsRef.current,
      },
      dialogs: {
        setIsSettingsOpen,
        setIsRevisionsOpen,
        setRevisions,
        setRevisionsContentId,
      },
      session: {
        setAutosaveFailure: setAutosaveFailureDeferred,
        resetComposerSelection: composer.resetSelection,
        setPendingRegionSwitch,
        setPendingRouteChange,
        setReloadAfterComposerClose,
      },
    },
    shared: { rootRef },
    composer: {
      isOpen: composer.isOpen,
      readState: composer.readState,
    },
    actions: { requestComposerClose, findEffectiveVisualEditRoot, isDirty: () => dirtyRef.current },
    active: enabled && isAdmin,
  });

  loadContentDataRef.current = loadContentData;
  const saveContentWithEdgeApi = useVisualEditContentWriter();

  const {
    retryDocumentLoad,
    cancelDeferredDocumentChange,
    handleInitializeCMSPage,
    probeBackendHealth,
  } = useVisualEditLoadLifecycle({
    route: {
      pathname,
      enabled,
      isAdmin,
      pageRegions,
      activeRegionId,
      activeRegionLabel: activeRegion?.label ?? null,
      documentSlug,
      targetLabel: target?.label ?? null,
    },
    load: loadContentData,
    document: {
      blocks,
      rootRef,
      findRoot: findEffectiveVisualEditRoot,
      describeUnsaveable: describeUnsaveableDocument,
    },
    guards: { dirtyRef, refuseOpenDraftReplacement, pathnameRef },
    deferred: {
      reloadAfterComposerClose,
      composerOpen: isVisualComposerOpen,
      setReloadAfterComposerClose,
      setPendingRegionSwitch,
    },
    backend: {
      setSaving: setSavingBackend,
      save: saveContentWithEdgeApi,
      setStatusLoading,
      setBackendStatus,
      setBackendSummary,
      refresh: () => router.refresh(),
      replace: (path) => router.replace(path),
    },
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const requested = new URLSearchParams(window.location.search).get('region');
    const next =
      requested && pageRegions.some((region) => region.id === requested) ? requested : null;
    setActiveRegionId((current) => (current === next ? current : next));
    if (!next) return;
    const frame = window.requestAnimationFrame(() => {
      highlightPageSection(document.querySelector<HTMLElement>(`[data-copy-region="${next}"]`));
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pageRegions, setActiveRegionId]);
  return {
    ...shell,
    loadContentData,
    saveContentWithEdgeApi,
    retryDocumentLoad,
    cancelDeferredDocumentChange,
    handleInitializeCMSPage,
    probeBackendHealth,
  };
}

type Shell6 = ReturnType<typeof useVisualEditShellLayer5>;
function useVisualEditShellLayer6(shell: Shell6) {
  const {
    router,
    pathname,
    enabled,
    isAdmin,
    activeRegionId,
    pageRegions,
    activateRegion,
    dirtyRef,
    blocks,
    setBlocks,
    blocksRef,
    savedBody,
    setSavedBody,
    documentLoadState,
    history,
    setHistory,
    historyRef,
    setRecoveredDraft,
    documentReadRefusal,
    commitBlocksRef,
    isDiffModalOpen,
    pendingRegionSwitch,
    setPendingRegionSwitch,
    pendingRouteChange,
    setPendingRouteChange,
    setReloadAfterComposerClose,
    composer,
    requestComposerClose,
    inlineSession,
    inlineSessionRef,
    imageSession,
    imageSessionRef,
    draftScope,
    refreshSections,
    setAutosaveFailureDeferred,
    loadContentData,
  } = shell;
  const body = useMemo(() => serializeBlocks(blocks), [blocks]);
  const dirty = documentLoadState === 'ready' && body !== savedBody;
  dirtyRef.current = dirty;

  useBeforeUnloadWarning(
    enabled && isAdmin && (dirty || Boolean(inlineSession) || Boolean(imageSession))
  );

  const {
    canExitVisualEditing,
    stayOnPendingRoute,
    discardPendingRoute,
    confirmRegionSwitch,
    selectRegion,
  } = useVisualEditNavigationActions({
    route: {
      pathname,
      enabled,
      isAdmin,
      replace: (path) => router.replace(path),
      pages: pageRegions,
    },
    document: {
      body,
      savedBody,
      dirty,
      regionId: activeRegionId,
      draftScope,
      setSavedBody,
      setRecoveredDraft,
      setAutosaveFailure: setAutosaveFailureDeferred,
    },
    composer: { isOpen: composer.isOpen, requestClose: requestComposerClose },
    sessions: {
      inlineOpen: () => inlineSessionRef.current !== null,
      imageOpen: () => imageSessionRef.current !== null,
      dirtyRef,
    },
    pending: {
      region: pendingRegionSwitch,
      route: pendingRouteChange,
      setRegion: setPendingRegionSwitch,
      setRoute: setPendingRouteChange,
      setReload: setReloadAfterComposerClose,
      activate: activateRegion,
      syncUrl: syncRegionParamInUrl,
    },
    load: loadContentData,
  });
  const modifiedBlocks = useMemo(
    () => buildModifiedBlocks(blocks, dirty, savedBody),
    [blocks, dirty, savedBody]
  );
  const {
    modifiedDataPoints,
    getModifiedDataPoints,
    refreshModifiedDataPoints,
    revertDataPoint: handleRevertDataPoint,
  } = useVisualEditDataPoints(enabled, isAdmin, pathname, isDiffModalOpen);
  const {
    commitBlocks,
    undo: handleUndo,
    redo: handleRedo,
  } = useVisualEditHistory({
    blocksRef,
    setBlocks,
    history,
    setHistory,
    historyRef,
    body,
    refreshSections,
    inlineEditOpen: () => inlineSessionRef.current !== null,
    imageEditOpen: () => imageSessionRef.current !== null,
    documentReadRefusal,
  });
  commitBlocksRef.current = commitBlocks;
  return {
    ...shell,
    body,
    dirty,
    canExitVisualEditing,
    stayOnPendingRoute,
    discardPendingRoute,
    confirmRegionSwitch,
    selectRegion,
    modifiedBlocks,
    modifiedDataPoints,
    getModifiedDataPoints,
    refreshModifiedDataPoints,
    handleRevertDataPoint,
    commitBlocks,
    handleUndo,
    handleRedo,
  };
}

type Shell7 = ReturnType<typeof useVisualEditShellLayer6>;
function useVisualEditShellLayer7a(shell: Shell7) {
  const {
    router,
    pathname,
    target,
    activeRegionId,
    documentSlug,
    activeRegion,
    blocksRef,
    contentRow,
    setContentRow,
    pageTitle,
    setPageTitle,
    setPageSlug,
    pageFeaturedImage,
    setPageStatus,
    setSavedBody,
    setRecoveredDraft,
    documentReadRefusal,
    describeUnsaveableDocument,
    refuseDocumentMutation,
    setSavingBackend,
    selectedBlockIdsRef,
    composer,
    inlineSessionRef,
    refuseOpenDraftReplacement,
    draftScope,
    setAutosaveFailureDeferred,
    loadContentData,
    saveContentWithEdgeApi,
    commitBlocks,
  } = shell;
  const handleImportPageJson = useVisualEditPageImport({
    refuseDocumentMutation,
    refuseOpenDraftReplacement,
    setPageTitle,
    setPageSlug,
    commitBlocks,
  });

  const handlePersistBlocks = useVisualEditPersistDocument({
    document: {
      row: contentRow,
      slug: documentSlug,
      pathname,
      regionId: activeRegionId,
      regionLabel: activeRegion?.label ?? null,
      title: pageTitle,
      featuredImage: pageFeaturedImage,
      targetLabel: target?.label ?? null,
    },
    guards: {
      refusal: describeUnsaveableDocument,
      inlineEditOpen: () => inlineSessionRef.current !== null,
      documentEpoch: () => loadContentData.documentEpochRef.current,
      save: saveContentWithEdgeApi,
      setSaving: setSavingBackend,
    },
    adopt: {
      setContentRow: (update) => setContentRow(update),
      setPageStatus,
      setSavedBody,
      setRecoveredDraft,
      setAutosaveFailure: setAutosaveFailureDeferred,
      clearDraft: () => clearDraft(draftScope),
      refresh: () => router.refresh(),
    },
  });

  const { writeToCopyRegion, writeToBlock } = useVisualEditCopyRegionWriter({
    document: {
      activeRegion,
      activeRegionId,
      contentRow,
      blocksRef,
      selectedBlockIdsRef,
      composer,
      setContentRow: (update) => setContentRow(update),
      setSavedBody,
      setRecoveredDraft,
      setAutosaveFailure: setAutosaveFailureDeferred,
      clearDraft: () => clearDraft(draftScope),
      draftScope,
      documentReadRefusal,
    },
    persist: {
      commitBlocks,
      persistBlocks: handlePersistBlocks,
      saveContent: saveContentWithEdgeApi,
      setSaving: setSavingBackend,
      refresh: () => router.refresh(),
      documentEpoch: () => loadContentData.documentEpochRef.current,
      router,
    },
  });

  return {
    ...shell,
    handleImportPageJson,
    handlePersistBlocks,
    writeToCopyRegion,
    writeToBlock,
  };
}

type Shell7a = ReturnType<typeof useVisualEditShellLayer7a>;

function useVisualEditShellLayer7b(shell: Shell7a) {
  const {
    enabled,
    isAdmin,
    router,
    contentRow,
    setContentRow,
    setPageStatus,
    documentLoadState,
    savingBackend,
    blocksRef,
    handleImportPageJson,
    documentReadRefusal,
    describeUnsaveableDocument,
    refuseDocumentMutation,
    setSavingBackend,
    dirtyRef,
    composer,
    inlineSession,
    setInlineSession,
    inlineSessionRef,
    imageSession,
    imageSessionRef,
    draftScope,
    locate,
    autosaveFailureSetterRef,
    body,
    dirty,
    commitBlocks,
    setBlocks,
    openVisualComposer,
    handlePersistBlocks,
    writeToCopyRegion,
    writeToBlock,
  } = shell;

  const { setAutosaveFailure } = useVisualEditAutosave({
    enabled,
    isAdmin,
    contentRow,
    dirty,
    savingBackend,
    inlineSession,
    imageSession,
    documentLoadState,
    body,
    draftScope,
    handlePersistBlocks,
    blocksRef,
    inlineSessionRef,
    imageSessionRef,
  });
  autosaveFailureSetterRef.current = setAutosaveFailure;

  const handleTogglePageStatus = useVisualEditPublication({
    contentRow,
    refuseDocumentMutation,
    inlineSessionRef,
    imageSessionRef,
    isComposerOpen: composer.isOpen,
    dirtyRef,
    blocksRef,
    handlePersistBlocks,
    setSavingBackend,
    setContentRow,
    setPageStatus,
    router,
  });

  const {
    openEditSection: handleOpenEditSection,
    addSection: handleAddNewSection,
    insertFromLibrary: handleInsertBlockFromLibrary,
  } = useVisualEditBlockAuthoring({
    blocksRef,
    inlineSessionRef,
    imageEditOpen: () => imageSessionRef.current !== null,
    refuseDocumentMutation,
    describeUnsaveableDocument,
    commitBlocks,
    setBlocks,
    openVisualComposer,
  });
  const { commitInlineEdit, cancelInlineEdit } = useInlineEditCommit({
    documentReadRefusal,
    describeUnsaveableDocument,
    locate,
    blocksRef,
    writeToBlock,
    writeToCopyRegion,
    router,
    setSavingBackend,
    inlineSessionRef,
    setInlineSession,
  });
  return {
    ...shell,
    handleImportPageJson,
    handlePersistBlocks,
    writeToCopyRegion,
    writeToBlock,
    setAutosaveFailure,
    handleTogglePageStatus,
    handleOpenEditSection,
    handleAddNewSection,
    handleInsertBlockFromLibrary,
    commitInlineEdit,
    cancelInlineEdit,
  };
}

type Shell8 = ReturnType<typeof useVisualEditShellLayer7b>;
function useVisualEditShellLayer8a(shell: Shell8) {
  const {
    setBlocks,
    blocksRef,
    setHistory,
    historyRef,
    documentReadRefusal,
    describeUnsaveableDocument,
    setMediaModalOpen,
    setMediaTarget,
    composer,
    inlineSessionRef,
    setImageSession,
    imageSessionRef,
    setIsUploadingImage,
    altTextModal,
    setAltTextModal,
    isSavingAlt,
    setIsSavingAlt,
    locate,
    refreshSections,
    commitBlocks,
    handlePersistBlocks,
    writeToCopyRegion,
    writeToBlock,
    commitInlineEdit,
  } = shell;
  const saveDocument = useVisualEditDocumentSave({
    blocksRef,
    inlineSessionRef,
    imageEditOpen: () => imageSessionRef.current !== null,
    describeUnsaveableDocument,
    commitInlineEdit,
    persistBlocks: handlePersistBlocks,
  });

  const openMediaLibrary = useCallback(
    (nextTarget: MediaTarget) => {
      if (inlineSessionRef.current) {
        toast.info('Save or cancel the inline text edit before changing media.');
        return;
      }
      if (imageSessionRef.current && nextTarget !== 'image-replace') {
        toast.info('Save or cancel the image edit before changing media.');
        return;
      }
      if (composer.isOpen()) {
        toast.info('Close the composer before changing media.');
        return;
      }
      setMediaTarget(nextTarget);
      setMediaModalOpen(true);
    },
    [setMediaTarget, setMediaModalOpen, composer.isOpen]
  );

  const {
    persistImageEdit,
    restoreImageSession,
    handleSaveImageAlt,
    saveAltText,
    cancelAltTextModal,
    handleDirectImageUpload,
  } = useVisualEditImageEditing({
    sessions: {
      imageSessionRef,
      setImageSession,
      setIsUploadingImage,
      altTextModal,
      setAltTextModal,
      isSavingAlt,
      setIsSavingAlt,
    },
    model: { blocksRef, historyRef, setHistory, commitBlocks, setBlocks, refreshSections, locate },
    write: {
      writeToBlock,
      writeToCopyRegion,
      inlineEditOpen: () => inlineSessionRef.current !== null,
      documentReadRefusal,
    },
    focusFallback: focusEditorFallback,
  });

  return {
    ...shell,
    saveDocument,
    openMediaLibrary,
    persistImageEdit,
    restoreImageSession,
    handleSaveImageAlt,
    saveAltText,
    cancelAltTextModal,
    handleDirectImageUpload,
  };
}

type Shell8a = ReturnType<typeof useVisualEditShellLayer8a>;

function useVisualEditShellLayer8b(shell: Shell8a) {
  const {
    isComposerWorkspace,
    enabled,
    isAdmin,
    blocksRef,
    setPageFeaturedImage,
    documentReadRefusal,
    describeUnsaveableDocument,
    activeBlockIndex,
    setActiveBlockIndex,
    sectionsRef,
    setMediaModalOpen,
    mediaTarget,
    composer,
    vcBlockIndex,
    openVisualComposer,
    inlineSession,
    setInlineSession,
    inlineSessionRef,
    inlineRegion,
    setInlineCounts,
    imageSession,
    setImageSession,
    imageSessionRef,
    openContextMenu,
    closeContextMenu,
    locate,
    commitBlocks,
    commitInlineEdit,
    cancelInlineEdit,
    saveDocument,
    openMediaLibrary,
    handleSaveImageAlt,
    saveAltText,
    cancelAltTextModal,
    handleDirectImageUpload,
    persistImageEdit,
    restoreImageSession,
  } = shell;

  const selectMedia = useVisualEditMediaSelection({
    mediaTarget,
    imageSession,
    imageSessionRef,
    setImageSession,
    vcBlockIndex,
    blocksRef,
    commitBlocks,
    setPageFeaturedImage,
    describeUnsaveableDocument,
    documentReadRefusal,
    persistImageEdit,
    setMediaModalOpen,
  });
  const {
    linkEntry,
    slashRangeRef,
    isSlashMenuOpen,
    setIsSlashMenuOpen,
    toggleSlashMenu,
    openLinkModal,
    runWithSlashSelection,
    handleConfirmLink,
    quickLinkRoutes,
    handleLinkCancel,
  } = useVisualEditLinkController({
    inline: { inlineSessionRef, inlineRegion },
    editing: { commitInlineEdit },
  });
  useVisualEditCanvasInteractions({
    enabled,
    isAdmin,
    isComposerWorkspace,
    inlineSession,
    imageSession,
    inlineSessionRef,
    imageSessionRef,
    setInlineSession,
    setImageSession,
    setInlineCounts,
    sectionsRef,
    blocksRef,
    activeBlockIndex,
    locate,
    composerOpen: composer.isOpen,
    openVisualComposer,
    setActiveBlockIndex,
    closeContextMenu,
    openContextMenu,
    documentReadRefusal,
    describeUnsaveableDocument,
    commitInlineEdit,
    cancelInlineEdit,
    restoreImageSession,
    applyInlineCommand: inlineRegion.apply,
    openLinkModal,
  });
  return {
    ...shell,
    saveDocument,
    openMediaLibrary,
    persistImageEdit,
    restoreImageSession,
    handleSaveImageAlt,
    saveAltText,
    cancelAltTextModal,
    handleDirectImageUpload,
    selectMedia,
    linkEntry,
    slashRangeRef,
    isSlashMenuOpen,
    setIsSlashMenuOpen,
    toggleSlashMenu,
    openLinkModal,
    runWithSlashSelection,
    handleConfirmLink,
    quickLinkRoutes,
    handleLinkCancel,
  };
}

type Shell9 = ReturnType<typeof useVisualEditShellLayer8b>;
function useVisualEditShellLayer9a(shell: Shell9) {
  const {
    sections,
    blocksRef,
    refuseDocumentMutation,
    activeBlockIndex,
    setActiveBlockIndex,
    selectedBlockIds,
    setSelectedBlockIds,
    setReorderConfirm,
    composer,
    applyComposerDraft,
    commitBlocks,
    handleUndo,
    handlePersistBlocks,
  } = shell;
  const sectionMutationScope: SectionMutationScope = {
    blocksRef,
    sections,
    selectedBlockIds,
    activeBlockIndex,
    composer,
    applyComposerDraft: () => applyComposerDraft(null),
    commitBlocks,
    persistBlocks: handlePersistBlocks,
    undo: handleUndo,
    refuseDocumentMutation,
    setSelectedBlockIds,
    setActiveBlockIndex,
    setReorderConfirm,
  };
  const { deleteSections: handleDeleteSections, deleteSection: handleDeleteSection } =
    useVisualEditSectionDeletion(sectionMutationScope);
  const handleMoveSection = useVisualEditSectionMove(sectionMutationScope);
  const { moveBlockTo, reorderWithConfirmation: handleReorderSectionWithConfirmation } =
    useVisualEditBlockReorder(sectionMutationScope);
  const { duplicate: handleDuplicateSection, convert: handleConvertSection } =
    useVisualEditSectionTransforms(sectionMutationScope);

  return {
    ...shell,
    sectionMutationScope,
    handleDeleteSections,
    handleDeleteSection,
    handleMoveSection,
    moveBlockTo,
    handleReorderSectionWithConfirmation,
    handleDuplicateSection,
    handleConvertSection,
  };
}

type Shell9a = ReturnType<typeof useVisualEditShellLayer9a>;

function useVisualEditShellLayer9b(shell: Shell9a) {
  const {
    sections,
    blocks,
    blocksRef,
    activeBlockIndex,
    setActiveBlockIndex,
    selectedBlockIds,
    selectedBlockIndexes,
    enabled,
    isAdmin,
    contentRow,
    moveBlockTo,
    handleMoveSection,
    selectBlockOnly,
    toggleBlockSelection,
    clearSelection,
    setReorderConfirm,
    setDeleteConfirmIndexes,
    setPendingRegionSwitch,
    setIsCommandPaletteOpen,
    setIsShortcutsOpen,
    setIsDiffModalOpen,
    setPageNavigatorOpen,
    setIsDataPointDrawerOpen,
    setIsA11yAuditorOpen,
    handleDuplicateSection,
    handleOpenEditSection,
    handleOpenBlockLibrary,
    toggleInspector,
    contextMenu,
    closeContextMenu,
    deleteConfirmIndexes,
    pendingRegionSwitch,
    reorderConfirm,
    isVisualComposerOpen,
    openVisualComposer,
    closeVisualComposer,
    inlineSession,
    inlineSessionRef,
    imageSession,
    describeUnsaveableDocument,
    locate,
    saveDocument,
    handleUndo,
    handleRedo,
  } = shell;

  const { blockDrag, blockFrames, beginBlockDrag } = useBlockDrag({
    sections,
    locate,
    disabled:
      isVisualComposerOpen ||
      Boolean(inlineSession) ||
      Boolean(imageSession) ||
      Boolean(describeUnsaveableDocument()),
    onDragStart: selectBlockOnly,
    onMove: (fromIndex, toIndex) => {
      const sec = sections.find((s) => s.blockIndex === fromIndex);
      setReorderConfirm({
        fromIndex,
        toIndex,
        label: sec?.label || `Block #${fromIndex + 1}`,
      });
    },
    totalBlocks: blocks.length,
  });

  const moveBlockToVisibleNeighbour = useCallback(
    (fromIndex: number, direction: 'up' | 'down') => {
      const frames = blockFrames();
      const position = frames.findIndex((frame) => frame.blockIndex === fromIndex);
      const neighbour =
        position === -1 ? undefined : frames[position + (direction === 'down' ? 1 : -1)];
      if (neighbour) {
        moveBlockTo(fromIndex, neighbour.blockIndex);
        return;
      }
      if (canMoveSection(sections, fromIndex, direction)) {
        void handleMoveSection(fromIndex, direction);
      }
    },
    [blockFrames, handleMoveSection, moveBlockTo, sections]
  );

  useVisualEditKeyboardShortcuts({
    enabled,
    isAdmin,
    contentRow,
    activeBlockIndex,
    setActiveBlockIndex,
    selectedBlockIds,
    selectedBlockIndexes,
    blocksRef,
    inlineSessionRef,
    locate,
    saveDocument,
    handleUndo,
    handleRedo,
    handleMoveSection,
    handleDuplicateSection,
    handleOpenEditSection,
    selectBlockOnly,
    toggleBlockSelection,
    clearSelection,
    isVisualComposerOpen,
    closeVisualComposer,
    openVisualComposer,
    handleOpenBlockLibrary,
    toggleInspector,
    contextMenu,
    closeContextMenu,
    deleteConfirmIndexes,
    pendingRegionSwitch,
    reorderConfirm,
    setPendingRegionSwitch,
    setDeleteConfirmIndexes: (value) => setDeleteConfirmIndexes(value),
    setReorderConfirm: (value) => setReorderConfirm(value),
    setCommandPaletteOpen: setIsCommandPaletteOpen,
    setShortcutsOpen: setIsShortcutsOpen,
    setDiffOpen: setIsDiffModalOpen,
    setPageNavigatorOpen: setPageNavigatorOpen,
    setDataPointDrawerOpen: setIsDataPointDrawerOpen,
    setA11yAuditorOpen: setIsA11yAuditorOpen,
  });

  return {
    ...shell,
    blockDrag,
    blockFrames,
    beginBlockDrag,
    moveBlockToVisibleNeighbour,
  };
}

type Shell9b = ReturnType<typeof useVisualEditShellLayer9b>;

function useVisualEditShellLayer9c(shell: Shell9b) {
  const {
    router,
    pathname,
    activeRegionId,
    documentSlug,
    contentRow,
    blocksRef,
    setContentRow,
    pageTitle,
    pageSlug,
    pageFeaturedImage,
    pageStatus,
    setSavedBody,
    setRecoveredDraft,
    documentReadRefusal,
    describeUnsaveableDocument,
    setSavingBackend,
    setIsSettingsOpen,
    setIsRevisionsOpen,
    revisionsContentId,
    setRevisionsContentId,
    setRevisions,
    setRevisionsLoading,
    composer,
    dirtyRef,
    inlineSessionRef,
    imageSessionRef,
    refuseOpenDraftReplacement,
    draftScope,
    loadContentData,
    saveContentWithEdgeApi,
  } = shell;

  const { handleOpenRevisions, openPageSettings, handleRestoreRevision, handleSavePageSettings } =
    useVisualEditPageDialogs({
      document: {
        contentRow,
        activeRegionId,
        pageTitle,
        pageSlug,
        pageStatus,
        pageFeaturedImage,
        documentSlug,
        pathname,
        draftScope,
        blocksRef,
        documentReadRefusal,
        describeUnsaveableDocument,
        setContentRow: (update) => setContentRow(update),
        setSavedBody,
        setRecoveredDraft,
      },
      sessions: {
        inlineSessionRef,
        imageSessionRef,
        composerOpen: composer.isOpen,
        dirtyRef,
      },
      revisions: {
        contentId: revisionsContentId,
        setOpen: setIsRevisionsOpen,
        setContentId: setRevisionsContentId,
        setLoading: setRevisionsLoading,
        setRevisions,
      },
      persist: {
        setSavingBackend,
        saveContent: saveContentWithEdgeApi,
        loadApi: loadContentData,
        refresh: () => router.refresh(),
      },
      setSettingsOpen: setIsSettingsOpen,
      refuseOpenDraftReplacement,
      clearDraft: () => clearDraft(draftScope),
    });

  return {
    ...shell,
    handleOpenRevisions,
    openPageSettings,
    handleRestoreRevision,
    handleSavePageSettings,
  };
}

type Shell10 = ReturnType<typeof useVisualEditShellLayer9c>;
function buildComposerPropsForShell(shell: Shell10) {
  const {
    isVisualComposerOpen,
    vcBlockIndex,
    blocks,
    vcSelectedBlockIndexes,
    vcSelectedTargets,
    vcSelectedBlockIds,
    vcTakenAnchorIds,
    composer,
    describeUnsaveableDocument,
    closeVisualComposer,
    revealBlock,
    navigateComposerBlock,
    handleMoveSection,
    applyComposerDraft,
    cancelDeferredDocumentChange,
    handleDeleteSection,
    handleDeleteSections,
    handleCopyBlockJson,
    handlePasteBlockJson,
  } = shell;
  return buildVisualComposerProps({
    state: {
      open: isVisualComposerOpen,
      block: vcBlockIndex !== null ? (blocks[vcBlockIndex] ?? null) : null,
      blockIndex: vcBlockIndex,
      selectedBlockIndexes: vcSelectedBlockIndexes,
      selectedBlockTargets: vcSelectedTargets,
      expectedSelectedCount: vcSelectedBlockIds.length,
      takenAnchorIds: vcTakenAnchorIds,
      initialMode: composer.mode,
      closeRequest: composer.closeRequest,
      applyBlockedReason: describeUnsaveableDocument() ?? undefined,
      canNavigatePrevious: vcBlockIndex !== null && vcBlockIndex > 0,
      canNavigateNext: vcBlockIndex !== null && vcBlockIndex < blocks.length - 1,
    },
    actions: {
      onClose: closeVisualComposer,
      onSaveBlock: composer.saveBlock,
      onSaveBlocks: composer.saveBlocks,
      onLocateBlock: revealBlock,
      onNavigateBlock: navigateComposerBlock,
      onMoveBlock: (dir) => {
        if (vcBlockIndex !== null) handleMoveSection(vcBlockIndex, dir);
      },
      onPreviewChange: applyComposerDraft,
      onCloseRequestCanceled: cancelDeferredDocumentChange,
      onDeleteBlock: handleDeleteSection,
      onDeleteBlocks: handleDeleteSections,
      onCopyBlockJson: handleCopyBlockJson,
      onPasteBlockJson: handlePasteBlockJson,
    },
  });
}

function useVisualEditShellLayer10(shell: Shell10) {
  const {
    enabled,
    isAdmin,
    pageRegions,
    sections,
    documentLoadState,
    documentReadRefusal,
    describeUnsaveableDocument,
    savingBackend,
    setEnabledSectionKeys,
    openCrmWithTab,
    setIsDiagnosticsModalOpen,
    pendingRegionSwitch,
    isVisualComposerOpen,
    inlineSession,
    imageSession,
    jumpTo,
    dirty,
    selectRegion,
    handleOpenEditSection,
    handleAddNewSection,
    openMediaLibrary,
    handleDeleteSection,
    handleMoveSection,
    handleDuplicateSection,
    handleConvertSection,
    handleOpenRevisions,
    openPageSettings,
  } = shell;
  useVisualEditEditorEvents({
    enabled,
    isAdmin,
    sections,
    setEnabledSectionKeys,
    selectRegion,
    jumpTo,
    handleOpenEditSection,
    handleAddNewSection,
    handleMoveSection,
    handleDuplicateSection,
    handleDeleteSection,
    handleConvertSection,
    handleOpenRevisions,
    openPageSettings,
    openMediaLibrary,
    openCrmWithTab,
    setIsDiagnosticsModalOpen,
  });

  const composerProps = buildComposerPropsForShell(shell);
  const pendingRegionLabel =
    pendingRegionSwitch?.stage !== 'page-confirm'
      ? null
      : pendingRegionSwitch.regionId === null
        ? 'Whole page'
        : (pageRegions.find((region) => region.id === pendingRegionSwitch.regionId)?.label ??
          'this region');

  const unsaveableReason = describeUnsaveableDocument();
  const sectionActionsAvailable = documentLoadState === 'ready' && !unsaveableReason;
  const paletteSaveBlockedReason = inlineSession
    ? (documentReadRefusal() ?? undefined)
    : (unsaveableReason ?? undefined);
  const paletteCanSave = (Boolean(inlineSession) || dirty) && !paletteSaveBlockedReason;
  const recoveredDraftBlockedReason =
    unsaveableReason ??
    (inlineSession
      ? 'Save or cancel the inline text edit before restoring the unsaved copy.'
      : imageSession
        ? 'Save or cancel the image edit before restoring the unsaved copy.'
        : isVisualComposerOpen
          ? 'Close the composer before restoring the unsaved copy.'
          : null);

  const importDisabled =
    Boolean(unsaveableReason) ||
    isVisualComposerOpen ||
    Boolean(inlineSession) ||
    Boolean(imageSession);
  const importTitle = inlineSession
    ? 'Save or cancel the inline text edit before importing a page snapshot'
    : imageSession
      ? 'Save or cancel the image edit before importing a page snapshot'
      : isVisualComposerOpen
        ? 'Close the composer before importing a page snapshot'
        : (unsaveableReason ?? 'Import page snapshot JSON file');
  const restoreDisabled =
    savingBackend ||
    dirty ||
    Boolean(unsaveableReason) ||
    isVisualComposerOpen ||
    Boolean(inlineSession) ||
    Boolean(imageSession);

  return {
    ...shell,
    composerProps,
    pendingRegionLabel,
    unsaveableReason,
    sectionActionsAvailable,
    paletteSaveBlockedReason,
    paletteCanSave,
    recoveredDraftBlockedReason,
    importDisabled,
    importTitle,
    restoreDisabled,
  };
}

type Shell11 = ReturnType<typeof useVisualEditShellLayer10>;
function buildCoreDocumentScope(shell: Shell11): Pick<VisualEditComposerScope, 'document'> {
  const {
    router,
    pathname,
    isComposerWorkspace,
    enabled,
    isAdmin,
    target,
    activeRegionId,
    activeRegion,
    renderedPageRegions,
    blocks,
    contentRow,
    pageTitle,
    pageSlug,
    pageFeaturedImage,
    pageStatus,
    savedBody,
    documentLoadState,
    history,
    recoveredDraft,
    setRecoveredDraft,
    documentReadRefusal,
    dirty,
    draftScope,
    unsaveableReason,
    recoveredDraftBlockedReason,
    retryDocumentLoad,
    selectRegion,
    pendingRegionLabel,
    commitBlocks,
  } = shell;
  return {
    document: {
      blocks,
      contentRow,
      pageTitle,
      pageSlug,
      pageFeaturedImage,
      pageStatus,
      history,
      documentLoadState,
      activeRegionId,
      activeRegion,
      renderedPageRegions,
      draftScope,
      dirty,
      savedBody,
      recoveredDraft,
      recoveredDraftBlockedReason,
      unsaveableReason,
      documentReadRefusal,
      restoreRecovered: () => {
        if (recoveredDraftBlockedReason) {
          toast.error(recoveredDraftBlockedReason);
          return;
        }
        if (!recoveredDraft) return;
        commitBlocks(recoveredDraft, null);
        setRecoveredDraft(null);
        toast.success('Recovered draft restored');
      },
      discardRecovered: () => {
        clearDraft(draftScope);
        setRecoveredDraft(null);
      },
      retryDocumentLoad,
      selectRegion,
      pushPost: () => router.push('/admin/content/new?type=post'),
      pendingRegionLabel,
      pathname,
      target,
      toggle: shell.toggle,
      enabled,
      isAdmin,
      isComposerWorkspace,
    },
  };
}

function buildCoreWorkspaceScope(
  shell: Shell11
): Pick<VisualEditComposerScope, 'composer' | 'selection' | 'sections'> {
  const {
    sections,
    sectionOverlays,
    showSectionBadges,
    setShowSectionBadges,
    showAllSectionBorders,
    setShowAllSectionBorders,
    activeBlockIndex,
    setActiveBlockIndex,
    selectedBlockIds,
    selectedBlockIndexes,
    selectBlockOnly,
    toggleBlockSelection,
    clearSelection,
    composer,
    isVisualComposerOpen,
    vcBlockIndex,
    vcSelectedBlockIds,
    vcSelectedBlockIndexes,
    vcSelectedTargets,
    vcTakenAnchorIds,
    hasCopiedStyles,
    setHasCopiedStyles,
    isComposerActiveForRail,
    savingBackend,
    enabledSectionKeys,
    blockFrames,
    beginBlockDrag,
    moveBlockToVisibleNeighbour,
    toggleSectionFrame,
    jumpTo,
    revealBlock,
    composerProps,
    sectionActionsAvailable,
  } = shell;
  return {
    composer: {
      api: composer,
      isOpen: isVisualComposerOpen,
      blockIndex: vcBlockIndex,
      selectedIds: vcSelectedBlockIds,
      selectedIndexes: new Set(vcSelectedBlockIndexes),
      selectedTargets: vcSelectedTargets,
      takenAnchorIds: vcTakenAnchorIds,
      props: composerProps,
      isActiveForRail: isComposerActiveForRail,
    },
    selection: {
      activeBlockIndex,
      selectedBlockIds,
      selectedBlockIndexes,
      setActiveBlockIndex,
      clearSelection,
      toggleBlockSelection,
      selectBlockOnly,
      hasCopiedStyles,
      setHasCopiedStyles,
    },
    sections: {
      sections,
      sectionOverlays,
      showSectionBadges,
      setShowSectionBadges,
      showAllSectionBorders,
      setShowAllSectionBorders,
      sectionActionsAvailable,
      savingBackend,
      enabledSectionKeys,
      blockFrames,
      beginBlockDrag,
      moveBlockToVisibleNeighbour,
      toggleSectionFrame,
      jumpTo,
      revealBlock,
    },
  };
}

function useVisualEditShellLayer11(shell: Shell11) {
  const coreScope = {
    ...buildCoreDocumentScope(shell),
    ...buildCoreWorkspaceScope(shell),
  };
  return { ...shell, coreScope };
}

type Shell12 = ReturnType<typeof useVisualEditShellLayer11>;
function useVisualEditShellLayer12(shell: Shell12) {
  const {
    inlineSession,
    inlineRegion,
    inlineCounts,
    setInlineCounts,
    imageSession,
    setImageSession,
    imageSessionRef,
    isUploadingImage,
    imageFileInputRef,
    altTextModal,
    setAltTextModal,
    isSavingAlt,
    restoreImageSession,
    handleSaveImageAlt,
    saveAltText,
    cancelAltTextModal,
    handleDirectImageUpload,
    linkEntry,
    slashRangeRef,
    isSlashMenuOpen,
    setIsSlashMenuOpen,
    toggleSlashMenu,
    openLinkModal,
    runWithSlashSelection,
    quickLinkRoutes,
  } = shell;
  const inlineScope: Pick<VisualEditComposerScope, 'inline' | 'link'> = {
    inline: {
      session: inlineSession,
      counts: inlineCounts,
      setCounts: setInlineCounts,
      region: { apply: (command) => inlineRegion.apply(command as InlineFormatCommand) },
      imageSession,
      isUploadingImage,
      imageFileInputRef,
      onUploadClick: () => imageFileInputRef.current?.click(),
      onDirectImageUpload: handleDirectImageUpload,
      onCancelImageEdit: (session) => {
        restoreImageSession(session);
        imageSessionRef.current = null;
        setImageSession(null);
        toast.info('Image changes cancelled');
      },
      onSaveImageAlt: handleSaveImageAlt,
      altTextModal,
      isSavingAlt,
      setAltTextModal: (modal) =>
        setAltTextModal(modal ? { ...modal, previousAlt: modal.session.element.alt } : null),
      setAltTextValue: (value) =>
        setAltTextModal((previous) => (previous ? { ...previous, value } : null)),
      cancelAltModal: cancelAltTextModal,
      saveAltText: () => void saveAltText(),
    },
    link: {
      entry: linkEntry,
      open: openLinkModal,
      quickRoutes: quickLinkRoutes,
      isSlashMenuOpen,
      toggleSlash: toggleSlashMenu,
      closeSlash: () => {
        slashRangeRef.current = null;
        setIsSlashMenuOpen(false);
      },
      runWithSlashSelection,
      insertFromSlash: () => runWithSlashSelection(() => openLinkModal({ url: '' })),
      openGhostwriter: () =>
        toast.info('Civic Ghostwriter AI ready — select text or click Ghostwriter'),
    },
  };
  return { ...shell, inlineScope };
}

type Shell13 = ReturnType<typeof useVisualEditShellLayer12>;
function useVisualEditShellLayer13(shell: Shell13) {
  const {
    setPageTitle,
    setPageSlug,
    setPageFeaturedImage,
    setPageStatus,
    backendStatus,
    statusLoading,
    savingBackend,
    backendSummary,
    isSettingsOpen,
    setIsSettingsOpen,
    previewTab,
    setPreviewTab,
    mediaModalOpen,
    setMediaModalOpen,
    isRevisionsOpen,
    setIsRevisionsOpen,
    revisionsContentId,
    setRevisionsContentId,
    isCRMPanelOpen,
    setIsCRMPanelOpen,
    crmTab,
    isShortcutsOpen,
    setIsShortcutsOpen,
    isDiagnosticsModalOpen,
    setIsDiagnosticsModalOpen,
    isBlockLibraryOpen,
    setIsBlockLibraryOpen,
    libraryTargetIndex,
    isPageNavigatorOpen,
    setPageNavigatorOpen,
    deleteConfirmIndexes,
    setDeleteConfirmIndexes,
    reorderConfirm,
    setReorderConfirm,
    pendingRegionSwitch,
    setPendingRegionSwitch,
    pendingRouteChange,
    revisions,
    revisionsLoading,
    titleId,
    slugId,
    featuredImageId,
    handleExportPageJson,
    probeBackendHealth,
    stayOnPendingRoute,
    discardPendingRoute,
    handleImportPageJson,
    selectMedia,
    handleRestoreRevision,
    handleSavePageSettings,
    unsaveableReason,
    importDisabled,
    importTitle,
    restoreDisabled,
  } = shell;
  const dialogsScope: Pick<VisualEditComposerScope, 'dialogs'> = {
    dialogs: {
      settingsOpen: isSettingsOpen,
      setSettingsOpen: setIsSettingsOpen,
      titleId,
      slugId,
      featuredImageId,
      setPageTitle,
      setPageSlug,
      setPageFeaturedImage,
      setPageStatus,
      previewTab,
      setPreviewTab,
      savePageSettings: handleSavePageSettings,
      exportPageJson: handleExportPageJson,
      importPageJson: handleImportPageJson,
      saveDisabled: savingBackend || Boolean(unsaveableReason),
      importDisabled,
      importTitle,
      savingBackend,
      mediaOpen: mediaModalOpen,
      setMediaOpen: setMediaModalOpen,
      selectMedia,
      revisionsOpen: isRevisionsOpen,
      setRevisionsOpen: setIsRevisionsOpen,
      revisionsContentId,
      setRevisionsContentId,
      revisionsLoading,
      revisions,
      restoreDisabled,
      restoreRevision: (id) => void handleRestoreRevision(id),
      shortcutsOpen: isShortcutsOpen,
      setShortcutsOpen: setIsShortcutsOpen,
      diagnosticsOpen: isDiagnosticsModalOpen,
      setDiagnosticsOpen: setIsDiagnosticsModalOpen,
      backendStatus,
      backendSummary,
      statusLoading,
      probeBackend: () => probeBackendHealth(),
      crmOpen: isCRMPanelOpen,
      setCrmOpen: setIsCRMPanelOpen,
      crmTab,
      blockLibraryOpen: isBlockLibraryOpen,
      setBlockLibraryOpen: setIsBlockLibraryOpen,
      libraryTargetIndex,
      pageNavigatorOpen: isPageNavigatorOpen,
      setPageNavigatorOpen: setPageNavigatorOpen,
      deleteConfirmIndexes,
      setDeleteConfirmIndexes,
      reorderConfirm,
      setReorderConfirm,
      pendingRegionSwitch,
      setPendingRegionSwitch,
      pendingRouteChange,
      stayOnPendingRoute,
      discardPendingRoute,
    },
  };
  return { ...shell, dialogsScope };
}

type Shell14 = ReturnType<typeof useVisualEditShellLayer13>;
function useVisualEditShellLayer14(shell: Shell14) {
  const {
    themeMode,
    effectiveTheme,
    cycleTheme,
    sidebarActiveTab,
    setSidebarActiveTab,
    openCrmWithTab,
    setIsShortcutsOpen,
    setIsDiagnosticsModalOpen,
    isCommandPaletteOpen,
    setIsCommandPaletteOpen,
    isDataPointDrawerOpen,
    setIsDataPointDrawerOpen,
    isA11yAuditorOpen,
    setIsA11yAuditorOpen,
    isDiffModalOpen,
    setIsDiffModalOpen,
    setPageNavigatorOpen,
    showHealthDetails,
    setShowHealthDetails,
    dockCollapsed,
    showInspector,
    toggleDockCollapsed,
    toggleInspector,
    viewportMode,
    deviceOrientation,
    setViewportMode,
    handleRotateOrientation,
    handleOpenBlockLibrary,
    confirmRegionSwitch,
    modifiedBlocks,
    modifiedDataPoints,
    handleRevertDataPoint,
    handleUndo,
    handleRedo,
    saveDocument,
    openMediaLibrary,
    moveBlockTo,
    handleOpenRevisions,
    openPageSettings,
    paletteSaveBlockedReason,
    paletteCanSave,
  } = shell;
  const chromeScope: Pick<VisualEditComposerScope, 'chrome'> = {
    chrome: {
      sidebarActiveTab,
      setSidebarActiveTab,
      dockCollapsed,
      toggleDockCollapsed,
      showInspector,
      toggleInspector,
      showHealthDetails,
      setShowHealthDetails,
      viewportMode,
      deviceOrientation,
      setViewportMode,
      rotateOrientation: handleRotateOrientation,
      themeMode,
      effectiveTheme,
      cycleTheme,
      modifiedBlocks,
      modifiedDataPoints,
      revertDataPoint: handleRevertDataPoint,
      commandPaletteOpen: isCommandPaletteOpen,
      setCommandPaletteOpen: setIsCommandPaletteOpen,
      dataPointDrawerOpen: isDataPointDrawerOpen,
      setDataPointDrawerOpen: setIsDataPointDrawerOpen,
      a11yOpen: isA11yAuditorOpen,
      setA11yOpen: setIsA11yAuditorOpen,
      diffOpen: isDiffModalOpen,
      setDiffOpen: setIsDiffModalOpen,
      paletteCanSave,
      paletteBlockedReason: paletteSaveBlockedReason,
      handleUndo,
      handleRedo,
      saveDocument: (message) => {
        void saveDocument(message);
      },
      openMedia: openMediaLibrary,
      openPageSettings,
      openRevisions: () => void handleOpenRevisions(),
      openCrmWithTab,
      openShortcuts: () => setIsShortcutsOpen(true),
      openDiagnostics: () => setIsDiagnosticsModalOpen(true),
      openDataPoints: () => setIsDataPointDrawerOpen(true),
      openA11y: () => setIsA11yAuditorOpen(true),
      openDiff: () => setIsDiffModalOpen(true),
      openBlockLibrary: handleOpenBlockLibrary,
      openNavigator: () => setPageNavigatorOpen(true),
      blockTypeOptions: BLOCK_TYPE_OPTIONS,
      confirmRegionSwitch,
      moveBlockTo,
    },
  };
  return { ...shell, chromeScope };
}

type Shell15 = ReturnType<typeof useVisualEditShellLayer14>;
function useVisualEditShellLayer15(shell: Shell15) {
  const {
    openVisualComposer,
    closeVisualComposer,
    requestComposerClose,
    navigateComposerBlock,
    contextMenu,
    contextMenuPosition,
    contextMenuRef,
    openContextMenu,
    closeContextMenu,
    handleContextMenuKeyDown,
    handleCopyBlockJson,
    handlePasteBlockJson,
    handleInitializeCMSPage,
    handlePersistBlocks,
    handleTogglePageStatus,
    handleOpenEditSection,
    handleAddNewSection,
    handleInsertBlockFromLibrary,
    commitInlineEdit,
    cancelInlineEdit,
    openMediaLibrary,
    handleDeleteSections,
    handleDeleteSection,
    handleMoveSection,
    handleReorderSectionWithConfirmation,
    handleDuplicateSection,
    handleConvertSection,
    blockDrag,
    blockFrames,
    beginBlockDrag,
  } = shell;
  const tailScope: Pick<VisualEditComposerScope, 'context' | 'drag' | 'actions'> = {
    context: {
      contextMenu,
      contextMenuPosition,
      contextMenuRef,
      openContextMenu,
      closeContextMenu,
      handleContextMenuKeyDown,
    },
    drag: { blockDrag, blockFrames, beginBlockDrag },
    actions: {
      cancelInline: cancelInlineEdit,
      commitInline: commitInlineEdit,
      persist: handlePersistBlocks,
      addSection: handleAddNewSection,
      insertTemplate: handleInsertBlockFromLibrary,
      openEditSection: handleOpenEditSection,
      openComposer: openVisualComposer,
      closeComposer: closeVisualComposer,
      requestComposerClose,
      navigateComposer: navigateComposerBlock,
      duplicateSection: handleDuplicateSection,
      moveSection: handleMoveSection,
      convertSection: (index, type, options) => void handleConvertSection(index, type, options),
      deleteSection: handleDeleteSection,
      deleteSections: handleDeleteSections,
      togglePageStatus: handleTogglePageStatus,
      initializeCmsPage: handleInitializeCMSPage,
      reorderWithConfirmation: handleReorderSectionWithConfirmation,
      copyBlockJson: handleCopyBlockJson,
      pasteBlockJson: () => void handlePasteBlockJson(),
      openMedia: openMediaLibrary,
      copyStyles: () => {},
      pasteStyles: () => {},
      onSlashCommand: () => {},
    },
  };
  return { ...shell, tailScope };
}

type Shell16 = ReturnType<typeof useVisualEditShellLayer15>;
function useVisualEditShellLayer16(shell: Shell16) {
  const { coreScope, inlineScope, dialogsScope, chromeScope, tailScope } = shell;
  const composerScope: VisualEditComposerScope = {
    ...coreScope,
    ...inlineScope,
    ...dialogsScope,
    ...chromeScope,
    ...tailScope,
  };
  return { ...shell, composerScope };
}

export function useVisualEditOverlayShell() {
  const s0 = useVisualEditShellLayer0();
  const s1 = useVisualEditShellLayer1(s0);
  const s2 = useVisualEditShellLayer2(s1);
  const s3a = useVisualEditShellLayer3a(s2);
  const s3 = useVisualEditShellLayer3b(s3a);
  const s4 = useVisualEditShellLayer4(s3);
  const s5 = useVisualEditShellLayer5(s4);
  const s6 = useVisualEditShellLayer6(s5);
  const s7a = useVisualEditShellLayer7a(s6);
  const s7 = useVisualEditShellLayer7b(s7a);
  const s8a = useVisualEditShellLayer8a(s7);
  const s8 = useVisualEditShellLayer8b(s8a);
  const s9a = useVisualEditShellLayer9a(s8);
  const s9b = useVisualEditShellLayer9b(s9a);
  const s9 = useVisualEditShellLayer9c(s9b);
  const s10 = useVisualEditShellLayer10(s9);
  const s11 = useVisualEditShellLayer11(s10);
  const s12 = useVisualEditShellLayer12(s11);
  const s13 = useVisualEditShellLayer13(s12);
  const s14 = useVisualEditShellLayer14(s13);
  const s15 = useVisualEditShellLayer15(s14);
  const s16 = useVisualEditShellLayer16(s15);
  return s16;
}
