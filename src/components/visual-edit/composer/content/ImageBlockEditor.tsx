'use client';

import { useRef } from 'react';
import { BLOCK_IMAGE_FIELD_COPY } from '@/components/editor/blocks/block-field-specs';
import { BlockFieldNotice, ImageBlockFields } from '@/components/editor/blocks/fields';
import { useImageDimensionsProbe } from '@/components/editor/blocks/use-image-dimensions-probe';
import { useImageUpload } from '@/components/editor/blocks/use-image-upload';
import {
  type MediaLibraryAsset,
  MediaSelectionControl,
} from '@/components/media/MediaSelectionControl';
import type { Block } from '@/lib/blocks';
import { StudioInput } from '../ui';

export interface ImageBlockEditorProps {
  currentBlock: Extract<Block, { type: 'image' }>;
  setCurrentBlock: (block: Block) => void;
  imageSrcId?: string;
  imageAltId?: string;
  imageCaptionId?: string;
}

/**
 * The visual composer's image inspector.
 *
 * The alt text, caption and alt rule are `ImageBlockFields`; the upload and
 * library triggers are `MediaSelectionControl`; an upload refusal is
 * `BlockFieldNotice`, the same alert the inline field renders. The source URL
 * and the manual size pair stay inspector presets because the inline field
 * shows a drop zone instead.
 */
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

  // The block each async selection started for. A file upload and a library
  // pick both write asynchronously, and the author can move to another block
  // before either lands; the result is dropped unless it still belongs to the
  // block that started it. The upload hook separately drops a result after
  // unmount, so the two guards cover both ways the target can change.
  const uploadTarget = useRef<string | null>(null);
  const libraryTarget = useRef<string | null>(null);

  const {
    busy: uploading,
    error: uploadError,
    upload,
  } = useImageUpload(({ url, width, height }) => {
    if (uploadTarget.current !== currentBlock.id) return;
    setCurrentBlock({ ...latestBlock.current, src: url, width, height });
  });

  const applyLibraryAsset = (asset: MediaLibraryAsset) => {
    if (libraryTarget.current !== currentBlock.id) return;
    setCurrentBlock({
      ...latestBlock.current,
      src: asset.url,
      width: asset.width,
      height: asset.height,
    });
  };

  useImageDimensionsProbe(currentBlock.src, (_url, dimensions) => {
    setCurrentBlock({
      ...latestBlock.current,
      width: dimensions.width,
      height: dimensions.height,
    });
  });

  return (
    <div className="space-y-3">
      <ImageBlockFields
        surface="inspector"
        src={currentBlock.src}
        alt={currentBlock.alt}
        caption={currentBlock.caption}
        altId={imageAltId}
        captionId={imageCaptionId}
        onAltChange={(alt) => setCurrentBlock({ ...currentBlock, alt })}
        onCaptionChange={(caption) => setCurrentBlock({ ...currentBlock, caption })}
        source={
          <>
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

            {/* Same control as the inline image field: upload a new file or pick an
                asset that already exists, with the URL and the size — measured from
                the upload, read from the catalogue, or probed from the library URL —
                written as one block update. */}
            <MediaSelectionControl
              variant="studio"
              uploadLabel="Upload"
              libraryLabel="Library"
              hint={BLOCK_IMAGE_FIELD_COPY.hint}
              busy={uploading}
              onFile={(file) => {
                uploadTarget.current = currentBlock.id;
                void upload(file);
              }}
              onAsset={applyLibraryAsset}
              onLibraryOpen={() => {
                libraryTarget.current = currentBlock.id;
              }}
            />

            {uploadError && (
              <BlockFieldNotice surface="inspector" testId="block-image-upload-error" tone="error">
                {uploadError}
              </BlockFieldNotice>
            )}
          </>
        }
      />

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
