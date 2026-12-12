'use client';

import { useRef } from 'react';
import {
  BLOCK_IMAGE_FIELD_COPY,
  BLOCK_TEXT_FIELD_SPECS,
  imageAltWarning,
} from '@/components/editor/blocks/block-field-specs';
import { useImageDimensionsProbe } from '@/components/editor/blocks/use-image-dimensions-probe';
import type { Block } from '@/lib/blocks';
import { StudioInput } from '../ui';

export interface ImageBlockEditorProps {
  currentBlock: Extract<Block, { type: 'image' }>;
  setCurrentBlock: (block: Block) => void;
  imageSrcId?: string;
  imageAltId?: string;
  imageCaptionId?: string;
}

const altSpec = BLOCK_TEXT_FIELD_SPECS['image-alt'];
const captionSpec = BLOCK_TEXT_FIELD_SPECS['image-caption'];

export function ImageBlockEditor({
  currentBlock,
  setCurrentBlock,
  imageSrcId,
  imageAltId,
  imageCaptionId,
}: ImageBlockEditorProps) {
  // The probe resolves after a debounce, so its callback must not close over a
  // block the inspector has already replaced. A latest-value ref is enough:
  // the only reader runs after the timer, never during this render.
  const latestBlock = useRef(currentBlock);
  latestBlock.current = currentBlock;

  useImageDimensionsProbe(currentBlock.src, (_url, dimensions) => {
    setCurrentBlock({
      ...latestBlock.current,
      width: dimensions.width,
      height: dimensions.height,
    });
  });

  const altWarning = imageAltWarning(currentBlock.src, currentBlock.alt);

  return (
    <div className="space-y-3">
      <StudioInput
        id={imageSrcId}
        type="url"
        label={BLOCK_IMAGE_FIELD_COPY.inspectorLabel}
        value={currentBlock.src}
        onChange={(val) =>
          setCurrentBlock({
            ...currentBlock,
            src: val,
            // A changed URL no longer describes the previous measurement. The
            // shared probe fills these back in once the new image loads, which
            // is the same transaction the inline image field makes.
            width: null,
            height: null,
          })
        }
        placeholder={BLOCK_IMAGE_FIELD_COPY.urlPlaceholder}
      />
      <StudioInput
        id={imageAltId}
        label={altSpec.inspectorLabel}
        value={currentBlock.alt}
        onChange={(val) => setCurrentBlock({ ...currentBlock, alt: val })}
        placeholder={altSpec.inspectorPlaceholder}
      />
      <StudioInput
        id={imageCaptionId}
        label={captionSpec.inspectorLabel}
        value={currentBlock.caption}
        onChange={(val) => setCurrentBlock({ ...currentBlock, caption: val })}
        placeholder={captionSpec.inspectorPlaceholder}
      />

      {/* Same accessibility nudge as the inline image editor, from the same
          shared rule. The composer was the one surface where an image could be
          published with no alt text and no warning at all. */}
      {altWarning && (
        <p
          role="status"
          data-testid="block-image-alt-warning"
          className="text-[11px] font-medium text-accent-gold"
        >
          {altWarning}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        <StudioInput
          type="number"
          label="Intrinsic Width (px)"
          value={currentBlock.width != null ? String(currentBlock.width) : ''}
          onChange={(val) =>
            setCurrentBlock({
              ...currentBlock,
              width: val ? Number(val) : null,
            })
          }
          placeholder="e.g. 1200"
        />
        <StudioInput
          type="number"
          label="Intrinsic Height (px)"
          value={currentBlock.height != null ? String(currentBlock.height) : ''}
          onChange={(val) =>
            setCurrentBlock({
              ...currentBlock,
              height: val ? Number(val) : null,
            })
          }
          placeholder="e.g. 630"
        />
      </div>
    </div>
  );
}
