'use client';

import type { Block } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import type { InlineBlockEditorProps } from './editor-props';

export function CodeBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'code') return null;

  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      <textarea
        value={block.text}
        onChange={(e) =>
          onUpdate(block.id, { text: e.target.value } as Partial<Block>, `type:text:${block.id}`)
        }
        rows={4}
        spellCheck={false}
        aria-label="Code block content"
        className="w-full rounded-lg border border-border bg-secondary px-3 py-2 font-mono text-sm text-ink-on-dark focus-visible:ring-2 focus-visible:ring-primary"
      />
    </div>
  );
}
