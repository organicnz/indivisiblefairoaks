'use client';

import { CodeBlockFields } from '@/components/editor/blocks/fields';
import type { Block } from '@/lib/blocks';
import { InlineBlockFrame } from './BlockFrame';
import type { InlineBlockEditorProps } from './editor-props';

/**
 * The inline code adapter. The frame and menu are shared; the textarea and its
 * two presets come from `CodeBlockFields`.
 */
export function CodeBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'code') return null;

  return (
    <InlineBlockFrame block={block} onPick={onPickBlock}>
      <CodeBlockFields
        surface="inline"
        value={block.text}
        onChange={(text) => onUpdate(block.id, { text } as Partial<Block>, `type:text:${block.id}`)}
      />
    </InlineBlockFrame>
  );
}
