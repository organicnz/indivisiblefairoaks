'use client';

import {
  BLOCK_IMAGE_FIELD_COPY,
  imageAltWarning,
} from '@/components/editor/blocks/block-field-specs';
import type { Block } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import { ContentImageInput } from '../ContentImageInput';
import { BlockTextField } from './BlockTextField';
import type { InlineBlockEditorProps } from './editor-props';

export function ImageBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'image') return null;

  const altWarning = imageAltWarning(block.src, block.alt);

  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      <div className="mb-3">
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
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <BlockTextField
          field="image-alt"
          value={block.alt}
          onChange={(alt) => onUpdate(block.id, { alt } as Partial<Block>, `type:alt:${block.id}`)}
        />
        <BlockTextField
          field="image-caption"
          value={block.caption}
          onChange={(caption) =>
            onUpdate(block.id, { caption } as Partial<Block>, `type:caption:${block.id}`)
          }
        />
      </div>
      {/*
        Alt text is not optional politeness here: the image block is the only
        way a photo reaches a page, and a missing alt attribute is announced as
        a filename by every screen reader. Nudge rather than block, because the
        serializer is shared with content the editor did not author.
      */}
      {altWarning && (
        <p
          role="status"
          data-testid="block-image-alt-warning"
          className="mt-2 text-[11px] font-medium text-accent-gold"
        >
          {altWarning}
        </p>
      )}
    </div>
  );
}
