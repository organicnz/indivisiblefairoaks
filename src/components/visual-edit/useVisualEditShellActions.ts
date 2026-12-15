'use client';

import { toast } from 'sonner';
import type { InlineFormatCommand } from '@/components/editor/inline-commands';
import { clearDraft } from '@/lib/draft-recovery';
import { buildVisualComposerProps } from './buildVisualComposerProps';
import { useVisualEditEditorEvents } from './useVisualEditEditorEvents';
import type { Shell10 } from './useVisualEditShellSections';
import type { VisualEditComposerScope } from './visual-edit-composer-scope';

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
    draftScope,
  } = shell;
  const block = vcBlockIndex !== null ? (blocks[vcBlockIndex] ?? null) : null;
  return buildVisualComposerProps({
    state: {
      open: isVisualComposerOpen,
      block,
      blockIndex: vcBlockIndex,
      recoveryScope: block ? `composer:${draftScope}:${block.id}` : undefined,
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

function useVisualEditShellActionsA(shell: Shell10) {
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

type Shell11 = ReturnType<typeof useVisualEditShellActionsA>;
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

function useVisualEditShellActionsB(shell: Shell11) {
  const coreScope = {
    ...buildCoreDocumentScope(shell),
    ...buildCoreWorkspaceScope(shell),
  };
  return { ...shell, coreScope };
}

type Shell12 = ReturnType<typeof useVisualEditShellActionsB>;
function useVisualEditShellActionsC(shell: Shell12) {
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
      region: {
        apply: (command) => inlineRegion.apply(command as InlineFormatCommand),
        insertEmoji: (emoji) => inlineRegion.insertText(emoji),
      },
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

export type Shell13 = ReturnType<typeof useVisualEditShellActions>;

export function useVisualEditShellActions(shell: Shell10) {
  return useVisualEditShellActionsC(useVisualEditShellActionsB(useVisualEditShellActionsA(shell)));
}
