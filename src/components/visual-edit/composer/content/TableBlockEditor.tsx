'use client';

import { TableEditorCanvas } from '@/components/editor/blocks/table/TableEditorCanvas';
import { type Block, normalizeTable } from '@/lib/blocks';
import type { SetComposerBlock } from './leaf-module-props';

export interface TableBlockEditorProps {
  currentBlock: Extract<Block, { type: 'table' }>;
  setCurrentBlock: SetComposerBlock;
  tableHeadId?: string;
  tableRowsId?: string;
}

/**
 * The inspector adapter for the shared table canvas. The canvas owns the
 * columns and rows studio, drag reorder and raw CSV mode.
 */
export function TableBlockEditor({
  currentBlock,
  setCurrentBlock,
  tableHeadId,
  tableRowsId,
}: TableBlockEditorProps) {
  return (
    <TableEditorCanvas
      surface="inspector"
      table={normalizeTable(currentBlock)}
      tableHeadId={tableHeadId}
      tableRowsId={tableRowsId}
      onChange={(next, intent) => setCurrentBlock({ ...currentBlock, ...next }, intent)}
    />
  );
}
