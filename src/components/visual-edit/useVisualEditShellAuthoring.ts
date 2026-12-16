'use client';

import { useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { useLinkGate } from '@/components/admin/editorial/useLinkGate';
import { type EditorCommandId, routeEditorCommand } from '@/components/editor/inline-commands';
import { focusEditorFallback } from '@/components/ui/focusable';
import type { LinkOverrideOptions } from '@/lib/content-links';
import { clearDraft } from '@/lib/draft-recovery';
import type { MediaTarget } from '@/types/unified';
import { useInlineEditCommit } from './useInlineEditCommit';
import { useVisualEditAutosave } from './useVisualEditAutosave';
import {
  useVisualEditBlockAuthoring,
  useVisualEditDocumentSave,
} from './useVisualEditBlockAuthoring';
import { useVisualEditCanvasInteractions } from './useVisualEditCanvasInteractions';
import { useVisualEditCopyRegionWriter } from './useVisualEditCopyRegionWriter';
import { useVisualEditPageImport } from './useVisualEditHistory';
import { useVisualEditImageEditing } from './useVisualEditImageEditing';
import { useVisualEditInlineConversion } from './useVisualEditInlineConversion';
import { useVisualEditLinkController } from './useVisualEditLinkController';
import { useVisualEditMediaSelection } from './useVisualEditMediaSelection';
import { useVisualEditPersistDocument } from './useVisualEditPersistDocument';
import { useVisualEditPublication } from './useVisualEditPublication';
import type { Shell7 } from './useVisualEditShellLoad';
import { visualEditGateIntent } from './visual-edit-link-gate';
import { VISUAL_COMPOSER_REFUSALS, visualEditSessionBlocker } from './visual-edit-session-guard';

function useVisualEditShellAuthoringA(shell: Shell7) {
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

type Shell7a = ReturnType<typeof useVisualEditShellAuthoringA>;

function useVisualEditShellAuthoringB(shell: Shell7a) {
  const {
    enabled,
    isAdmin,
    router,
    contentRow,
    setContentRow,
    setPageStatus,
    handleInitializeCMSPage: initializeCMSPage,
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
    documentSlug,
    pageStatus,
    dirty,
    commitBlocks,
    setBlocks,
    openVisualComposer,
    handlePersistBlocks,
    writeToCopyRegion,
    writeToBlock,
  } = shell;

  /*
   * The gate is created before autosave so the idle write can be held while a
   * banner is up: a stopped publish leaves the document dirty, and the 2.5 s
   * timer would otherwise write the same body to the live row behind it.
   */
  const linkGate = useLinkGate({ body, slug: documentSlug ?? '' });
  const publicationRef = useRef<(options?: LinkOverrideOptions) => Promise<void>>(async () => {});

  const { setAutosaveFailure } = useVisualEditAutosave({
    enabled: enabled && !linkGate.pending,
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

  const rawTogglePageStatus = useVisualEditPublication({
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
  publicationRef.current = rawTogglePageStatus;

  /**
   * Connect, gated by the same policy as every other write. It creates the
   * document's first row as published, so the write makes the URL live even
   * though there is no row yet; the policy returns `publish` for it.
   */
  const handleInitializeCMSPage = useCallback(() => {
    if (linkGate.busy()) return;
    const intent = visualEditGateIntent({
      write: 'initialize',
      rowStatus: contentRow?.status ?? null,
      pageStatus,
    });
    if (intent === null) {
      linkGate.clear();
      void initializeCMSPage();
      return;
    }
    void linkGate.request(
      intent,
      () => void initializeCMSPage(),
      () => void initializeCMSPage({ allowBrokenLinks: true })
    );
  }, [contentRow?.status, initializeCMSPage, linkGate, pageStatus]);

  /**
   * The status toggle, gated. Taking a page down runs at once; publishing runs
   * the shared check first and holds the write while the banner is up.
   */
  const handleTogglePageStatus = useCallback(() => {
    if (linkGate.busy()) return;
    const intent = visualEditGateIntent({
      write: 'publication',
      rowStatus: contentRow?.status ?? null,
      pageStatus,
    });
    if (intent === null) {
      linkGate.clear();
      void publicationRef.current();
      return;
    }
    void linkGate.request(
      intent,
      () => void publicationRef.current(),
      () => void publicationRef.current({ allowBrokenLinks: true })
    );
  }, [contentRow?.status, linkGate, pageStatus]);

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
    linkGate,
    handleInitializeCMSPage,
    handleTogglePageStatus,
    handleOpenEditSection,
    handleAddNewSection,
    handleInsertBlockFromLibrary,
    commitInlineEdit,
    cancelInlineEdit,
  };
}

type Shell8 = ReturnType<typeof useVisualEditShellAuthoringB>;
function useVisualEditShellAuthoringC(shell: Shell8) {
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
    contentRow,
    pageStatus,
    linkGate,
  } = shell;
  const rawSaveDocument = useVisualEditDocumentSave({
    blocksRef,
    inlineSessionRef,
    imageEditOpen: () => imageSessionRef.current !== null,
    describeUnsaveableDocument,
    commitInlineEdit,
    persistBlocks: handlePersistBlocks,
  });

  /**
   * The save every entry point shares (⌘S, the command palette, the diff modal's
   * Save & Publish All, the sidebar), gated. A save of a draft changes nothing
   * live and runs at once; a save of a published page writes the body to the
   * live row, so it asks the shared rule first.
   */
  const saveDocument = useCallback(
    (message: string) => {
      if (linkGate.busy()) return;
      const intent = visualEditGateIntent({
        write: 'save',
        rowStatus: contentRow?.status ?? null,
        pageStatus,
      });
      if (intent === null) {
        linkGate.clear();
        void rawSaveDocument(message);
        return;
      }
      void linkGate.request(
        intent,
        () => void rawSaveDocument(message),
        () => void rawSaveDocument(message, { allowBrokenLinks: true })
      );
    },
    [contentRow?.status, linkGate, pageStatus, rawSaveDocument]
  );

  const openMediaLibrary = useCallback(
    (nextTarget: MediaTarget) => {
      // The composer's image inspector owns both an upload and a library pick,
      // scoped to its own block. This path stays refused because it would write
      // the page image behind the open draft.
      const blocked = visualEditSessionBlocker(
        {
          inlineEditOpen: Boolean(inlineSessionRef.current),
          imageEditOpen: Boolean(imageSessionRef.current) && nextTarget !== 'image-replace',
          composerOpen: composer.isOpen(),
        },
        'changing media',
        { composerMessage: VISUAL_COMPOSER_REFUSALS.changePageImage }
      );
      if (blocked) {
        toast.info(blocked);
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

type Shell8a = ReturnType<typeof useVisualEditShellAuthoringC>;

function useVisualEditShellAuthoringD(shell: Shell8a) {
  const {
    isComposerWorkspace,
    enabled,
    isAdmin,
    activeRegionId,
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
    handlePersistBlocks,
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
  const { convertInlineBlock } = useVisualEditInlineConversion({
    activeRegionId,
    blocksRef,
    inlineSessionRef,
    setInlineSession,
    locate,
    describeUnsaveableDocument,
    commitBlocks,
    persistBlocks: handlePersistBlocks,
  });
  const applyInlineCommand = useCallback(
    (command: EditorCommandId) => {
      routeEditorCommand(command, {
        applyInline: (inlineCommand) => {
          inlineRegion.apply(inlineCommand);
        },
        convertBlock: (blockCommand) => {
          void convertInlineBlock(blockCommand);
        },
      });
    },
    [convertInlineBlock, inlineRegion]
  );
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
    applyInlineCommand,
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
    applyInlineCommand,
  };
}

export type Shell9 = ReturnType<typeof useVisualEditShellAuthoring>;

export function useVisualEditShellAuthoring(shell: Shell7) {
  return useVisualEditShellAuthoringD(
    useVisualEditShellAuthoringC(useVisualEditShellAuthoringB(useVisualEditShellAuthoringA(shell)))
  );
}
