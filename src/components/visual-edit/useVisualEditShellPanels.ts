'use client';

import { type FormEvent, useCallback } from 'react';
import type { Shell13 } from './useVisualEditShellActions';
import { BLOCK_TYPE_OPTIONS } from './visual-edit-block-types';
import type { VisualEditComposerScope } from './visual-edit-composer-scope';
import { visualEditGateIntent } from './visual-edit-link-gate';

function useVisualEditShellPanelsA(shell: Shell13) {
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
    contentRow,
    pageStatus,
    linkGate,
    unsaveableReason,
    importDisabled,
    importTitle,
    restoreDisabled,
  } = shell;

  /**
   * The settings dialog writes the body and the status together, so its save
   * is a publish path too. A save that leaves the page a draft runs at once.
   */
  const requestSettingsSave = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      if (linkGate.busy()) return;
      const intent = visualEditGateIntent({
        write: 'settings',
        rowStatus: contentRow?.status ?? null,
        pageStatus,
      });
      if (intent === null) {
        linkGate.clear();
        void handleSavePageSettings(event);
        return;
      }
      void linkGate.request(
        intent,
        () => void handleSavePageSettings(event),
        () => void handleSavePageSettings(event, { allowBrokenLinks: true })
      );
    },
    [contentRow?.status, handleSavePageSettings, linkGate, pageStatus]
  );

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
      savePageSettings: requestSettingsSave,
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

type Shell14 = ReturnType<typeof useVisualEditShellPanelsA>;
function useVisualEditShellPanelsB(shell: Shell14) {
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
    linkGate,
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
      linkGate: {
        links: linkGate.broken,
        intent: linkGate.intent,
        onConfirm: linkGate.confirm,
      },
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

type Shell15 = ReturnType<typeof useVisualEditShellPanelsB>;
function useVisualEditShellPanelsC(shell: Shell15) {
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

type Shell16Input = ReturnType<typeof useVisualEditShellPanelsC>;
function useVisualEditShellPanelsD(shell: Shell16Input) {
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

export function useVisualEditShellPanels(shell: Shell13) {
  return useVisualEditShellPanelsD(
    useVisualEditShellPanelsC(useVisualEditShellPanelsB(useVisualEditShellPanelsA(shell)))
  );
}

export type Shell16 = ReturnType<typeof useVisualEditShellPanels>;
