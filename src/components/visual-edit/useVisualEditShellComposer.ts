'use client';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useInlineRegion } from '@/components/editor';
import { applyVisualEditRail } from '@/lib/visual-edit-layout';
import { useVisualEditComposer, type VisualEditComposerPreview } from './useVisualEditComposer';
import { useVisualEditContextMenu } from './useVisualEditContextMenu';
import type { Shell3 } from './useVisualEditShellDialogs';
import { useVisualEditViewport } from './useVisualEditViewport';
import { getStylesClipboard } from './VisualComposerInspector';
import { VISUAL_COMPOSER_REFUSALS, visualEditSessionBlocker } from './visual-edit-session-guard';
import type { ImageEditSession, InlineEditSession } from './visual-edit-types';

function useVisualEditShellComposerA(shell: Shell3) {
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
    const blocked = visualEditSessionBlocker(
      {
        inlineEditOpen: Boolean(inlineSessionRef.current),
        imageEditOpen: Boolean(imageSessionRef.current),
      },
      'changing the page'
    );
    if (blocked) {
      toast.info(blocked);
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

type Shell3a = ReturnType<typeof useVisualEditShellComposerA>;

function useVisualEditShellComposerB(shell: Shell3a) {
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
    const blocked = visualEditSessionBlocker(
      {
        inlineEditOpen: Boolean(inlineSessionRef.current),
        imageEditOpen: Boolean(imageSessionRef.current),
        composerOpen: composer.isOpen(),
      },
      'reloading the document',
      { composerMessage: VISUAL_COMPOSER_REFUSALS.replaceDraft }
    );
    if (blocked) {
      toast.info(blocked);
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
    [setDockCollapsed, setLibraryTargetIndex, setSidebarActiveTab]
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
export type Shell4 = ReturnType<typeof useVisualEditShellComposer>;

export function useVisualEditShellComposer(shell: Shell3) {
  return useVisualEditShellComposerB(useVisualEditShellComposerA(shell));
}
