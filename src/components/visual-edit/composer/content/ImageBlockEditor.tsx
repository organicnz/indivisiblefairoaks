'use client';

import { Loader2, Upload } from 'lucide-react';
import { useRef } from 'react';
import {
  BLOCK_IMAGE_FIELD_COPY,
  BLOCK_TEXT_FIELD_SPECS,
  imageAltWarning,
} from '@/components/editor/blocks/block-field-specs';
import { useImageDimensionsProbe } from '@/components/editor/blocks/use-image-dimensions-probe';
import { useImageUpload } from '@/components/editor/blocks/use-image-upload';
import type { Block } from '@/lib/blocks';
import { CONTENT_IMAGE_ACCEPT } from '@/lib/content-image';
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
  const fileRef = useRef<HTMLInputElement>(null);

  // The composer is the primary authoring path, so it uploads the same way the
  // inline editor does: one shared rule set, one shared transaction, and the
  // server's measured dimensions written together with the URL.
  const {
    busy: uploading,
    error: uploadError,
    upload,
  } = useImageUpload(({ url, width, height }) => {
    setCurrentBlock({ ...latestBlock.current, src: url, width, height });
  });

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

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          data-testid="block-image-upload"
          aria-busy={uploading}
          onClick={() => fileRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-[10px] font-bold text-slate-200 transition-colors hover:border-accent-gold/40 hover:text-white focus-visible:ring-2 focus-visible:ring-accent-gold disabled:opacity-60"
        >
          {uploading ? (
            <Loader2 size={12} className="animate-spin" aria-hidden="true" />
          ) : (
            <Upload size={12} aria-hidden="true" />
          )}
          {uploading ? 'Uploading…' : 'Upload'}
        </button>
        <span className="text-[10px] text-slate-400">{BLOCK_IMAGE_FIELD_COPY.hint}</span>
        <input
          ref={fileRef}
          type="file"
          accept={CONTENT_IMAGE_ACCEPT}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
            // Reset so re-picking the same file fires onChange again.
            event.target.value = '';
          }}
        />
      </div>

      {uploadError && (
        <p role="alert" className="text-[11px] font-medium text-accent-red">
          {uploadError}
        </p>
      )}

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
