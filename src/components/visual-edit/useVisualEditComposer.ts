'use client';

import { type MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { applyBlockShell, type Block, readBlockShell } from '@/lib/blocks';
import { sectionLabelForBlock } from '@/lib/visual-sections';
import type { ComposerDraftPreview } from './useComposerPagePreview';
import { collectAnchorIds, findAnchorOwner } from './visual-edit-overlay-helpers';

/** The block model and selection actions the composer reads or changes. */
export interface VisualEditComposerDocument {
  blocks: Block[];
  blocksRef: { current: Block[] };
  selectedIndexes: ReadonlySet<number>;
  setActiveBlock: (index: number | null) => void;
  selectOnly: (index: number) => void;
  setBlocks: (blocks: Block[]) => void;
  commitBlocks: (blocks: Block[], coalesceKey?: string | null) => void;
  refusal: () => string | null;
  refuseMutation: () => boolean;
}

/** The chrome the composer opens into. */
export interface VisualEditComposerChrome {
  setDockCollapsed: (collapsed: boolean) => void;
  setSidebarTab: (tab: 'composer') => void;
}

export interface VisualEditComposerPreview {
  apply: (draft: ComposerDraftPreview | null) => void;
  commit: (blockIndexes: number[]) => void;
}

export interface VisualEditComposerScope {
  document: VisualEditComposerDocument;
  chrome: VisualEditComposerChrome;
  preview: MutableRefObject<VisualEditComposerPreview>;
  active: boolean;
}

export interface VisualEditComposerTarget {
  index: number;
  id?: string;
  label: string;
  type: string;
}

export interface VisualEditComposerApi {
  open: boolean;
  blockId: string | null;
  blockIndex: number | null;
  mode: 'block' | 'section';
  selectedIds: string[];
  selectedIndexes: number[];
  selectedTargets: VisualEditComposerTarget[];
  takenAnchorIds: string[];
  closeRequest: number;
  isOpen: () => boolean;
  readState: () => { blockIndex: number | null; selectedIds: string[] };
  openComposer: (mode: 'block' | 'section', blockIndex: number) => void;
  close: () => void;
  requestClose: () => void;
  navigate: (direction: 'previous' | 'next') => void;
  saveBlock: (
    updatedBlock: Block,
    customClasses?: string,
    anchorId?: string,
    customStyle?: string
  ) => boolean;
  saveBlocks: (
    updatedBlock: Block,
    blockIndexes: number[],
    customClasses?: string,
    anchorId?: string,
    customStyle?: string
  ) => boolean;
  reconcileAfterDelete: (deletedIndexes: number[], nextBlocks: Block[]) => () => void;
  resetSelection: () => void;
}

/**
 * The Visual Composer's own state.
 *
 * The panel edits one block, or a batch of selected blocks, while the page
 * behind it is the live preview. The open flag, the target block id, the batch
 * target ids and the close-request token are one session: opening replaces the
 * session, navigating moves it, deleting reconciles it, and closing clears the
 * batch without forgetting which block was last open.
 *
 * The target is held by id, not index. A reorder must not retarget the panel,
 * and a deleted block must close it rather than silently select a neighbour.
 */
export function useVisualEditComposer(scope: VisualEditComposerScope): VisualEditComposerApi {
  const { document, chrome, preview, active } = scope;
  const {
    blocks,
    blocksRef,
    selectedIndexes,
    setActiveBlock,
    selectOnly,
    setBlocks,
    commitBlocks,
    refusal,
    refuseMutation,
  } = document;
  const { setDockCollapsed, setSidebarTab } = chrome;

  const [open, setOpen] = useState(false);
  const [blockId, setBlockId] = useState<string | null>(null);
  const [mode, setMode] = useState<'block' | 'section'>('block');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [closeRequest, setCloseRequest] = useState(0);

  const blockIndex = useMemo(() => {
    if (blockId === null) return null;
    const index = blocks.findIndex((block) => block.id === blockId);
    return index === -1 ? null : index;
  }, [blocks, blockId]);

  const selectedBlockIndexes = useMemo(() => {
    const indexes: number[] = [];
    blocks.forEach((block, index) => {
      if (selectedIds.includes(block.id)) indexes.push(index);
    });
    return indexes;
  }, [blocks, selectedIds]);

  const selectedTargets = useMemo<VisualEditComposerTarget[]>(
    () =>
      selectedBlockIndexes.map((index) => {
        const target = blocks[index];
        return {
          index,
          id: target?.id,
          label: target ? sectionLabelForBlock(target) : 'Removed block',
          type: target?.type ?? 'unsupported',
        };
      }),
    [blocks, selectedBlockIndexes]
  );

  const takenAnchorIds = useMemo(() => collectAnchorIds(blocks, blockIndex), [blockIndex, blocks]);

  const applyDraft = useCallback(
    (draft: ComposerDraftPreview | null) => preview.current.apply(draft),
    [preview]
  );
  const commitDraft = useCallback(
    (blockIndexes: number[]) => preview.current.commit(blockIndexes),
    [preview]
  );

  useEffect(() => {
    if (!active) applyDraft(null);
  }, [active, applyDraft]);

  const stateRef = useRef({ blockIndex, selectedIds, open });
  stateRef.current = { blockIndex, selectedIds, open };

  const readState = useCallback(() => {
    const { blockIndex: index, selectedIds: ids } = stateRef.current;
    return { blockIndex: index, selectedIds: ids };
  }, []);
  const isOpen = useCallback(() => stateRef.current.open, []);

  const openComposer = useCallback(
    (nextMode: 'block' | 'section', blockIndexToOpen: number) => {
      const reason = refusal();
      if (reason) {
        toast.error(reason);
        return;
      }
      const target = blocksRef.current[blockIndexToOpen];
      if (!target) return;

      const selected = Array.from(selectedIndexes);
      const batchIds = selected
        .map((index) => blocksRef.current[index]?.id)
        .filter((id): id is string => Boolean(id));
      /*
       * Batch mode only when the block the inspector was opened for is itself
       * part of the selection. Opening the composer for an unselected block is
       * a request to style *that* block; applying to a different selection
       * behind it would be an invisible write.
       */
      const useBatch = selected.length > 1 && selected.includes(blockIndexToOpen);

      setActiveBlock(blockIndexToOpen);
      setBlockId(target.id);
      setSelectedIds(useBatch ? batchIds : []);
      if (!useBatch) selectOnly(blockIndexToOpen);
      setMode(nextMode);
      setDockCollapsed(false);
      setOpen(true);
      setSidebarTab('composer');
    },
    [
      blocksRef,
      refusal,
      selectOnly,
      selectedIndexes,
      setActiveBlock,
      setDockCollapsed,
      setSidebarTab,
    ]
  );

  const close = useCallback(() => {
    setOpen(false);
    setSelectedIds([]);
  }, []);

  const requestClose = useCallback(() => {
    setCloseRequest((request) => request + 1);
  }, []);

  const navigate = useCallback(
    (direction: 'previous' | 'next') => {
      const from = stateRef.current.blockIndex;
      if (from === null) return;
      const target = from + (direction === 'next' ? 1 : -1);
      if (target < 0 || target >= blocksRef.current.length) return;

      const block = blocksRef.current[target];
      if (!block) return;
      setBlockId(block.id);
      setSelectedIds([]);
      selectOnly(target);
    },
    [blocksRef, selectOnly]
  );

  const saveBlock = useCallback(
    (
      updatedBlock: Block,
      customClasses?: string,
      anchorId?: string,
      customStyle?: string
    ): boolean => {
      const index = stateRef.current.blockIndex;
      if (index === null) return false;
      if (refuseMutation()) return false;

      if (anchorId) {
        const owner = findAnchorOwner(blocksRef.current, index, anchorId);
        if (owner !== null) {
          toast.error(
            `Anchor id “${anchorId}” is already used by block #${owner + 1}. Choose a different id.`
          );
          return false;
        }
      }

      const nextBlock =
        customClasses || anchorId || customStyle
          ? applyBlockShell(updatedBlock, { customClasses, anchorId, customStyle })
          : updatedBlock;

      const nextBlocks = [...blocksRef.current];
      nextBlocks[index] = nextBlock;
      setBlocks(nextBlocks);
      commitBlocks(nextBlocks, `vc-edit:${index}`);
      commitDraft([index]);
      toast.success(`Block #${index + 1} customized`);
      return true;
    },
    [blocksRef, commitBlocks, commitDraft, refuseMutation, setBlocks]
  );

  const saveBlocks = useCallback(
    (
      _updatedBlock: Block,
      blockIndexes: number[],
      customClasses?: string,
      anchorId?: string,
      customStyle?: string
    ): boolean => {
      if (refuseMutation()) return false;
      const nextBlocks = [...blocksRef.current];
      if (anchorId) {
        toast.info('Anchor IDs are not applied when styling multiple blocks.');
      }

      for (const index of blockIndexes) {
        const block = nextBlocks[index];
        if (!block) continue;
        const existing = readBlockShell(block);
        if (customClasses || anchorId || customStyle || existing) {
          // A batch is design-only: the target keeps the anchor id and inline
          // CSS it already owned. The primary block's custom CSS is never
          // forwarded (the panel passes `undefined`), and an existing style is
          // restored here instead of being removed by the new shell.
          nextBlocks[index] = applyBlockShell(block, {
            customClasses,
            anchorId: existing?.anchorId || undefined,
            customStyle: customStyle ?? (existing?.style || undefined),
          });
        }
      }

      setBlocks(nextBlocks);
      commitBlocks(nextBlocks, `vc-batch-edit:${blockIndexes.join(',')}`);
      commitDraft(blockIndexes);
      toast.success(`Styled ${blockIndexes.length} blocks`);
      return true;
    },
    [blocksRef, commitBlocks, commitDraft, refuseMutation, setBlocks]
  );

  /**
   * Drop deleted blocks from the composer session.
   *
   * Returns the inverse for a failed delete. The panel's block is cleared only
   * when it was deleted; with blocks left it moves to the nearest surviving
   * index, and with none it closes.
   */
  const reconcileAfterDelete = useCallback(
    (deletedIndexes: number[], nextBlocks: Block[]): (() => void) => {
      const prior = {
        blockId: stateRef.current.blockIndex === null ? null : blockId,
        selectedIds: [...selectedIds],
        open,
      };
      const deleted = new Set(deletedIndexes.map((index) => blocks[index]?.id).filter(Boolean));
      setSelectedIds((previous) => previous.filter((id) => !deleted.has(id)));

      const currentIndex = stateRef.current.blockIndex;
      if (currentIndex !== null && deletedIndexes.includes(currentIndex)) {
        if (nextBlocks.length > 0) {
          const fallback = Math.max(0, Math.min(currentIndex, nextBlocks.length - 1));
          setBlockId(nextBlocks[fallback]?.id ?? null);
        } else {
          setBlockId(null);
          setOpen(false);
        }
      }

      return () => {
        setBlockId(prior.blockId);
        setSelectedIds(prior.selectedIds);
        setOpen(prior.open);
      };
    },
    [blockId, blocks, open, selectedIds]
  );

  const resetSelection = useCallback(() => setSelectedIds([]), []);

  return {
    open,
    blockId,
    blockIndex,
    mode,
    selectedIds,
    selectedIndexes: selectedBlockIndexes,
    selectedTargets,
    takenAnchorIds,
    closeRequest,
    isOpen,
    readState,
    openComposer,
    close,
    requestClose,
    navigate,
    saveBlock,
    saveBlocks,
    reconcileAfterDelete,
    resetSelection,
  };
}
