'use client';

import type { Block } from '@/lib/blocks';
import type { SetComposerBlock } from './leaf-module-props';
import { RichTextListEditor } from './RichTextEditor';

export interface ListBlockEditorProps {
  currentBlock: Extract<Block, { type: 'bulletList' | 'orderedList' }>;
  setCurrentBlock: SetComposerBlock;
  listItemsId?: string;
}

export function ListBlockEditor({
  currentBlock,
  setCurrentBlock,
  listItemsId,
}: ListBlockEditorProps) {
  return (
    <RichTextListEditor
      id={listItemsId}
      ordered={currentBlock.type === 'orderedList'}
      items={currentBlock.items}
      onChange={(items, intent) => setCurrentBlock({ ...currentBlock, items }, intent)}
      confirmDelete={true}
    />
  );
}
