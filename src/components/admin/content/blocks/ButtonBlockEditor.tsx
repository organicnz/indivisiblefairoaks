'use client';

import { ButtonBlockFields } from '@/components/editor/blocks/fields';
import type { Block } from '@/lib/blocks';
import { InlineBlockFrame } from './BlockFrame';
import type { InlineBlockEditorProps } from './editor-props';

/**
 * The inline button adapter. The frame and menu are shared; the label,
 * destination and publish-time link rule come from `ButtonBlockFields`.
 */
export function ButtonBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'button') return null;

  return (
    <InlineBlockFrame block={block} onPick={onPickBlock}>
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
    </InlineBlockFrame>
  );
}
