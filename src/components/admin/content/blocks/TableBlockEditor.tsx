'use client';

import { TableEditorCanvas } from '@/components/editor/blocks/table/TableEditorCanvas';
import type { Block } from '@/lib/blocks';
import { normalizeTable } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import type { InlineBlockEditorProps } from './editor-props';

/**
 * The inline adapter for the shared table canvas. It supplies only the block
 * menu and the model write; the table operations and presentation live in
 * `TableEditorCanvas`.
 */
export function TableBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'table') return null;

  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      <TableEditorCanvas
        surface="inline"
        table={normalizeTable(block)}
        onChange={(next) => onUpdate(block.id, next as Partial<Block>, null)}
      />
    </div>
  );
}
