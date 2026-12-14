'use client';

import { BLOCK_IMAGE_FIELD_COPY } from '@/components/editor/blocks/block-field-specs';
import { ImageBlockFields } from '@/components/editor/blocks/fields';
import type { Block } from '@/lib/blocks';
import { ContentImageInput } from '../ContentImageInput';
import { InlineBlockFrame } from './BlockFrame';
import type { InlineBlockEditorProps } from './editor-props';

/**
 * The inline image adapter.
 *
 * The frame and block menu come from `InlineBlockFrame`, the alt text, caption
 * and alt rule from `ImageBlockFields`, and the upload transaction from
 * `ContentImageInput`. This file supplies only the model write.
 */
export function ImageBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'image') return null;

  return (
    <InlineBlockFrame block={block} onPick={onPickBlock}>
      <ImageBlockFields
        surface="inline"
        src={block.src}
        alt={block.alt}
        caption={block.caption}
        onAltChange={(alt) => onUpdate(block.id, { alt } as Partial<Block>, `type:alt:${block.id}`)}
        onCaptionChange={(caption) =>
          onUpdate(block.id, { caption } as Partial<Block>, `type:caption:${block.id}`)
        }
        source={
          <ContentImageInput
            label={BLOCK_IMAGE_FIELD_COPY.label}
            hint={BLOCK_IMAGE_FIELD_COPY.hint}
            value={block.src}
            onChange={(src, dimensions) => {
              /*
               * The dimensions ride along with the URL, so the block gets them in
               * the same update that sets `src` and undo treats the pair as one
               * step. They are what the serializer emits as `width` / `height`,
               * which is the browser's only way to reserve an image's box before
               * the bytes arrive.
               *
               * A URL typed by hand arrives with no measurement, so the existing
               * dimensions are cleared rather than left describing the previous
               * image.
               */
              onUpdate(
                block.id,
                {
                  src,
                  width: dimensions?.width ?? null,
                  height: dimensions?.height ?? null,
                } as Partial<Block>,
                `type:src:${block.id}`
              );
            }}
          />
        }
      />
    </InlineBlockFrame>
  );
}
