'use client';

import type { Block } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import { ContentImageInput } from '../ContentImageInput';
import type { InlineBlockEditorProps } from './editor-props';

export function ImageBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'image') return null;

  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      <div className="mb-3">
        <ContentImageInput
          label="Image"
          hint="JPEG, PNG, WebP or GIF, up to 5MB"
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
        <label className="block text-xs font-medium text-muted-foreground">
          Alt text
          <input
            type="text"
            value={block.alt}
            onChange={(e) =>
              onUpdate(block.id, { alt: e.target.value } as Partial<Block>, `type:alt:${block.id}`)
            }
            placeholder="Describe the image for screen readers"
            className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
          />
        </label>
        <label className="block text-xs font-medium text-muted-foreground">
          Caption
          <input
            type="text"
            value={block.caption}
            onChange={(e) =>
              onUpdate(
                block.id,
                { caption: e.target.value } as Partial<Block>,
                `type:caption:${block.id}`
              )
            }
            placeholder="Optional"
            className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
          />
        </label>
      </div>
      {/*
        Alt text is not optional politeness here: the image block is the only
        way a photo reaches a page, and a missing alt attribute is announced as
        a filename by every screen reader. Nudge rather than block, because the
        serializer is shared with content the editor did not author.
      */}
      {block.src && !block.alt.trim() && (
        <p className="mt-2 text-[11px] font-medium text-accent-gold">
          Add alt text so this image is described to screen reader users.
        </p>
      )}
    </div>
  );
}
