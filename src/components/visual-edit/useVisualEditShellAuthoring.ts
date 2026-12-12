'use client';

import { useCallback } from 'react';
import { toast } from 'sonner';
import { focusEditorFallback } from '@/components/ui/focusable';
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
import { useVisualEditLinkController } from './useVisualEditLinkController';
import { useVisualEditMediaSelection } from './useVisualEditMediaSelection';
import { useVisualEditPersistDocument } from './useVisualEditPersistDocument';
import { useVisualEditPublication } from './useVisualEditPublication';
import type { Shell7 } from './useVisualEditShellLoad';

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
        // The composer's image inspector now owns both an upload and a library
        // pick, scoped to its own block. This path stays refused because it
        // would write the page image behind the open draft.
        toast.info(
          "Close the composer to change the page image. Use the image inspector's Library button for a block."
        );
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

export type Shell9 = ReturnType<typeof useVisualEditShellAuthoring>;

export function useVisualEditShellAuthoring(shell: Shell7) {
  return useVisualEditShellAuthoringD(
    useVisualEditShellAuthoringC(useVisualEditShellAuthoringB(useVisualEditShellAuthoringA(shell)))
  );
}
