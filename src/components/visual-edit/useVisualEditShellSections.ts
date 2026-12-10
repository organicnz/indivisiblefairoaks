'use client';

import { useCallback } from 'react';
import { clearDraft } from '@/lib/draft-recovery';
import { canMoveSection } from '@/lib/visual-sections';
import type { SectionMutationScope } from './section-mutation-scope';
import { useBlockDrag } from './useBlockDrag';
import { useVisualEditKeyboardShortcuts } from './useVisualEditKeyboardShortcuts';
import { useVisualEditPageDialogs } from './useVisualEditPageDialogs';
import {
  useVisualEditBlockReorder,
  useVisualEditSectionDeletion,
  useVisualEditSectionMove,
  useVisualEditSectionTransforms,
} from './useVisualEditSectionMutations';
import type { Shell9 } from './useVisualEditShellAuthoring';

function useVisualEditShellSectionsA(shell: Shell9) {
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

type Shell9a = ReturnType<typeof useVisualEditShellSectionsA>;

function useVisualEditShellSectionsB(shell: Shell9a) {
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

type Shell9b = ReturnType<typeof useVisualEditShellSectionsB>;

function useVisualEditShellSectionsC(shell: Shell9b) {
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

export type Shell10 = ReturnType<typeof useVisualEditShellSections>;

export function useVisualEditShellSections(shell: Shell9) {
  return useVisualEditShellSectionsC(
    useVisualEditShellSectionsB(useVisualEditShellSectionsA(shell))
  );
}
