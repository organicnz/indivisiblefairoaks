'use client';

import { ButtonBlockFields } from '@/components/editor/blocks/fields';
import type { Block } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import type { InlineBlockEditorProps } from './editor-props';

export function ButtonBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'button') return null;

  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      <ButtonBlockFields
        surface="inline"
        label={block.label}
        href={block.href}
        onLabelChange={(label) =>
          onUpdate(block.id, { label } as Partial<Block>, `type:label:${block.id}`)
        }
        onHrefChange={(href) =>
          onUpdate(block.id, { href } as Partial<Block>, `type:href:${block.id}`)
        }
      />
    </div>
  );
}
