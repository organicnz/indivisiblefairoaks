'use client';
import { useRef, useState } from 'react';
import type { ContentRevision } from '@/lib/actions/content';
import type { Block } from '@/lib/blocks';
import type { VisualSection } from '@/lib/visual-sections';
import { useVisualEditChrome } from './useVisualEditChrome';
import { useVisualEditDialogState } from './useVisualEditDialogState';
import type { Shell2 } from './useVisualEditShellDocument';

export function useVisualEditShellDialogs(shell: Shell2) {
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

export type Shell3 = ReturnType<typeof useVisualEditShellDialogs>;
