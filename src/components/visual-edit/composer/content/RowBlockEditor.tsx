'use client';

import type { Block, InsertableBlockType, RowBlock } from '@/lib/blocks';
import { RowEditorCanvas } from './RowEditorCanvas';

export interface RowBlockEditorProps {
  currentBlock: RowBlock;
  setCurrentBlock: (block: Block) => void;
  /** Append an empty column, keeping every existing column where it is. */
  onAddColumn: () => void;
  /** Remove the column at this position; the studio owns the merge. */
  onRemoveColumn: (columnIndex: number) => void;
  onAddBlock: (columnIndex: number, kind: InsertableBlockType) => void;
  onReorderBlock: (columnIndex: number, blockId: string, targetIndex: number) => void;
  onRemoveBlock: (blockId: string) => void;
}

/**
 * The visual composer's row surface.
 *
 * The adapter passes the selected row and the studio's model writes. Every
 * column card, block row, drag handle and label lives in `RowEditorCanvas`, so
 * the surface cannot grow a second copy of the row chrome.
 */
export function RowBlockEditor({
  currentBlock,
  setCurrentBlock,
  onAddColumn,
  onRemoveColumn,
  onAddBlock,
  onReorderBlock,
  onRemoveBlock,
}: RowBlockEditorProps) {
  return (
    <RowEditorCanvas
      row={currentBlock}
      setCurrentBlock={setCurrentBlock}
      onAddColumn={onAddColumn}
      onRemoveColumn={onRemoveColumn}
      onAddBlock={onAddBlock}
      onReorderBlock={onReorderBlock}
      onRemoveBlock={onRemoveBlock}
    />
  );
}
