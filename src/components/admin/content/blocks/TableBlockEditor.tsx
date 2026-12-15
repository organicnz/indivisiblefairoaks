'use client';

import { TableEditorCanvas } from '@/components/editor/blocks/table/TableEditorCanvas';
import { normalizeTable } from '@/lib/blocks';
import { InlineBlockFrame } from './BlockFrame';
import type { InlineBlockEditorProps } from './editor-props';

/**
 * The inline adapter for the shared table canvas. The frame and block menu are
 * shared too; this file supplies only the model write.
 */
export function TableBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'table') return null;

  return (
    <InlineBlockFrame block={block} onPick={onPickBlock}>
      <TableEditorCanvas
        surface="inline"
        table={normalizeTable(block)}
        onChange={(next, intent) =>
          onUpdate(block.id, next, intent ? `${block.id}:${intent}` : null)
        }
      />
    </InlineBlockFrame>
  );
}
