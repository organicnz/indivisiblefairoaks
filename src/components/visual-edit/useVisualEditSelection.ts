'use client';

import { type Dispatch, type SetStateAction, useCallback, useMemo, useState } from 'react';
import type { Block } from '@/lib/blocks';

export interface VisualEditSelectionApi {
  activeBlockIndex: number | null;
  setActiveBlockIndex: (index: number | null) => void;
  selectedBlockIds: Set<string>;
  setSelectedBlockIds: Dispatch<SetStateAction<Set<string>>>;
  selectedBlockIndexes: ReadonlySet<number>;
  selectBlockOnly: (index: number) => void;
  toggleBlockSelection: (index: number) => void;
  clearSelection: () => void;
}

/**
 * Block selection for the in-page editor.
 *
 * Selection is stored by block id, not by index. Reordering, deleting or
 * inserting a section shifts every index after it, and a selection held by
 * index would then style the wrong blocks. Ids survive those edits, and an
 * index that no longer resolves is dropped from the derived set.
 */
export function useVisualEditSelection(
  blocks: Block[],
  blocksRef: { current: Block[] }
): VisualEditSelectionApi {
  const [activeBlockIndex, setActiveBlockIndex] = useState<number | null>(null);
  const [selectedBlockIds, setSelectedBlockIdsState] = useState<Set<string>>(new Set());

  const selectedBlockIndexes = useMemo(() => {
    const indexes = new Set<number>();
    blocks.forEach((block, index) => {
      if (selectedBlockIds.has(block.id)) indexes.add(index);
    });
    return indexes;
  }, [blocks, selectedBlockIds]);

  /** Replace the selection with a single block (plain click). */
  const selectBlockOnly = useCallback(
    (index: number) => {
      const block = blocksRef.current[index];
      if (!block) return;
      setSelectedBlockIdsState(new Set([block.id]));
      setActiveBlockIndex(index);
    },
    [blocksRef]
  );

  /** Toggle one block into/out of a multi-selection (Cmd/Ctrl+click). */
  const toggleBlockSelection = useCallback(
    (index: number) => {
      const block = blocksRef.current[index];
      if (!block) return;
      setSelectedBlockIdsState((previous) => {
        const next = new Set(previous);
        if (next.has(block.id)) next.delete(block.id);
        else next.add(block.id);
        return next;
      });
      setActiveBlockIndex(index);
    },
    [blocksRef]
  );

  /** Clear the selection entirely. */
  const clearSelection = useCallback(() => {
    setSelectedBlockIdsState(new Set());
    setActiveBlockIndex(null);
  }, []);

  return {
    activeBlockIndex,
    setActiveBlockIndex,
    selectedBlockIds,
    setSelectedBlockIds: setSelectedBlockIdsState,
    selectedBlockIndexes,
    selectBlockOnly,
    toggleBlockSelection,
    clearSelection,
  };
}
