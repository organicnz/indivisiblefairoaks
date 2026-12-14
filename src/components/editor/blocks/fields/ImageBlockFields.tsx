'use client';

import type { ReactNode } from 'react';
import { imageAltWarning } from '../block-field-specs';
import { BlockFieldNotice } from './BlockFieldNotice';
import { BlockTextField } from './BlockTextField';
import { BLOCK_EDITOR_PRESETS, type BlockEditorSurface } from './presets';

export interface ImageBlockFieldsProps {
  surface: BlockEditorSurface;
  src: string;
  alt: string;
  caption: string;
  onAltChange: (value: string) => void;
  onCaptionChange: (value: string) => void;
  /** The surface's source control: inline upload field or composer media studio. */
  source: ReactNode;
  altId?: string;
  captionId?: string;
}

/**
 * The alt text, caption and accessibility nudge of an image block.
 *
 * The source control stays a surface preset: the inline row uses the compact
 * upload field and the composer adds a media library and manual dimensions.
 * The fields and the alt rule are shared so neither surface can ship an
 * unlabelled image quietly.
 */
export function ImageBlockFields({
  surface,
  src,
  alt,
  caption,
  onAltChange,
  onCaptionChange,
  source,
  altId,
  captionId,
}: ImageBlockFieldsProps) {
  const preset = BLOCK_EDITOR_PRESETS[surface];
  const altWarning = imageAltWarning(src, alt);

  return (
    <div className="space-y-3">
      {surface === 'inspector' ? <div className={preset.sourceClass}>{source}</div> : source}
      <div className={preset.fieldsClass}>
        <BlockTextField
          field="image-alt"
          value={alt}
          onChange={onAltChange}
          surface={surface}
          id={altId}
        />
        <BlockTextField
          field="image-caption"
          value={caption}
          onChange={onCaptionChange}
          surface={surface}
          id={captionId}
        />
      </div>
      {altWarning ? (
        <BlockFieldNotice surface={surface} testId="block-image-alt-warning">
          {altWarning}
        </BlockFieldNotice>
      ) : null}
    </div>
  );
}
