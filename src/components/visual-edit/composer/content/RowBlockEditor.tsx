'use client';

import type { ContentBlock, InsertableBlockType, RowBlock } from '@/lib/blocks';
import { RowEditorCanvas } from './RowEditorCanvas';

export interface RowBlockEditorProps {
  currentBlock: RowBlock;
  /** Append an empty column, keeping every existing column where it is. */
  onAddColumn: () => void;
  /** Remove the column at this position; the studio owns the merge. */
  onRemoveColumn: (columnIndex: number) => void;
  onAddBlock: (columnIndex: number, kind: InsertableBlockType) => void;
  onReorderBlock: (columnIndex: number, blockId: string, targetIndex: number) => void;
  onRemoveBlock: (blockId: string) => void;
  /** Move a column to a new position; the studio owns the model write. */
  onMoveColumn: (fromIndex: number, toIndex: number) => void;
  /** Replace one nested block; the studio owns the model write. */
  onUpdateLeaf: (blockId: string, next: ContentBlock, intent?: string | null) => void;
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
  onAddColumn,
  onRemoveColumn,
  onAddBlock,
  onReorderBlock,
  onRemoveBlock,
  onMoveColumn,
  onUpdateLeaf,
}: RowBlockEditorProps) {
  return (
    <RowEditorCanvas
      row={currentBlock}
      onAddColumn={onAddColumn}
      onRemoveColumn={onRemoveColumn}
      onAddBlock={onAddBlock}
      onReorderBlock={onReorderBlock}
      onRemoveBlock={onRemoveBlock}
      onMoveColumn={onMoveColumn}
      onUpdateLeaf={onUpdateLeaf}
    />
  );
}
