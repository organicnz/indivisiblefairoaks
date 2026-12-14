'use client';

import { CodeBlockFields } from '@/components/editor/blocks/fields';
import type { Block } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import type { InlineBlockEditorProps } from './editor-props';

export function CodeBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'code') return null;

  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      <CodeBlockFields
        surface="inline"
        value={block.text}
        onChange={(text) => onUpdate(block.id, { text } as Partial<Block>, `type:text:${block.id}`)}
      />
    </div>
  );
}
