'use client';

import { useCallback, useState } from 'react';
import type { MediaTarget } from '@/types/unified';

/**
 * Open/closed state for every overlay dialog and transient panel.
 *
 * These are UI state, not document state: closing a dialog must never alter the
 * saved row. Grouping them here keeps the overlay's document lifecycle readable
 * and gives the surface one honest source for what is open.
 */
export function useVisualEditDialogState(pathname: string) {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<'serp' | 'social'>('serp');
  const [mediaOpen, setMediaOpen] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<MediaTarget>('section');
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [revisionsContentId, setRevisionsContentId] = useState<number | null>(null);
  const [crmOpen, setCrmOpen] = useState(false);
  const [crmTab, setCrmTab] = useState<'constituents' | 'events' | 'news' | 'links'>(
    'constituents'
  );
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [dataPointDrawerOpen, setDataPointDrawerOpen] = useState(false);
  const [a11yOpen, setA11yOpen] = useState(false);
  const [diffOpen, setDiffOpen] = useState(false);
  const [blockLibraryOpen, setBlockLibraryOpen] = useState(false);
  const [libraryTargetIndex, setLibraryTargetIndex] = useState<number | null>(null);
  const [pageNavigatorOpen, setPageNavigatorOpen] = useState(false);
  const [deleteConfirmIndexes, setDeleteConfirmIndexes] = useState<number[] | null>(null);
  const [reorderConfirm, setReorderConfirm] = useState<{
    fromIndex: number;
    toIndex: number;
    label: string;
  } | null>(null);
  const [pendingRegionSwitch, setPendingRegionSwitch] = useState<{
    regionId: string | null;
    stage: 'page-confirm' | 'composer-close';
  } | null>(null);
  const [pendingRouteChange, setPendingRouteChange] = useState<{
    restoreRoute: string;
  } | null>(null);
  const [reloadAfterComposerClose, setReloadAfterComposerClose] = useState(false);

  const openCrmWithTab = useCallback(
    (tab?: 'constituents' | 'events' | 'news' | 'links') => {
      if (tab) setCrmTab(tab);
      else if (pathname === '/events') setCrmTab('events');
      else if (pathname === '/news') setCrmTab('news');
      else if (pathname === '/links') setCrmTab('links');
      else setCrmTab('constituents');
      setCrmOpen(true);
    },
    [pathname]
  );

  return {
    settingsOpen,
    setSettingsOpen,
    previewTab,
    setPreviewTab,
    mediaOpen,
    setMediaOpen,
    mediaTarget,
    setMediaTarget,
    revisionsOpen,
    setRevisionsOpen,
    revisionsContentId,
    setRevisionsContentId,
    crmOpen,
    setCrmOpen,
    crmTab,
    openCrmWithTab,
    shortcutsOpen,
    setShortcutsOpen,
    diagnosticsOpen,
    setDiagnosticsOpen,
    commandPaletteOpen,
    setCommandPaletteOpen,
    dataPointDrawerOpen,
    setDataPointDrawerOpen,
    a11yOpen,
    setA11yOpen,
    diffOpen,
    setDiffOpen,
    blockLibraryOpen,
    setBlockLibraryOpen,
    libraryTargetIndex,
    setLibraryTargetIndex,
    pageNavigatorOpen,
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
  };
}
