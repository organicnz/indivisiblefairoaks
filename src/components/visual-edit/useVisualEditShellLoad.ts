'use client';

import { useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { serializeBlocks } from '@/lib/blocks';
import { highlightPageSection } from '@/lib/visual-edit-mode';
import { syncRegionParamInUrl } from '@/lib/visual-edit-url';
import { useBeforeUnloadWarning } from './useBeforeUnloadWarning';
import { useComposerPagePreview } from './useComposerPagePreview';
import { useVisualEditContentWriter } from './useVisualEditBackend';
import { useVisualEditDataPoints } from './useVisualEditDataPoints';
import { useVisualEditDocumentJson } from './useVisualEditDocumentJson';
import type { VisualEditDocumentLoadApi } from './useVisualEditDocumentLoad';
import { useVisualEditDocumentLoad } from './useVisualEditDocumentLoad';
import { useVisualEditHistory } from './useVisualEditHistory';
import { useVisualEditLoadLifecycle } from './useVisualEditLoadLifecycle';
import { useVisualEditLocate } from './useVisualEditLocate';
import { useVisualEditNavigationActions } from './useVisualEditNavigationActions';
import {
  useVisualEditSectionOverlays,
  useVisualEditSectionPairing,
} from './useVisualEditSectionModel';
import type { Shell4 } from './useVisualEditShellComposer';
import { buildModifiedBlocks } from './visual-edit-modified-blocks';

function useVisualEditShellLoadA(shell: Shell4) {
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

type Shell5 = ReturnType<typeof useVisualEditShellLoadA>;
function useVisualEditShellLoadB(shell: Shell5) {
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

type Shell6 = ReturnType<typeof useVisualEditShellLoadB>;
function useVisualEditShellLoadC(shell: Shell6) {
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

export type Shell7 = ReturnType<typeof useVisualEditShellLoad>;

export function useVisualEditShellLoad(shell: Shell4) {
  return useVisualEditShellLoadC(useVisualEditShellLoadB(useVisualEditShellLoadA(shell)));
}
