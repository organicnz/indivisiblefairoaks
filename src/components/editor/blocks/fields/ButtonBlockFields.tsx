'use client';

import type { ReactNode } from 'react';
import { buttonHrefWarning } from '../block-field-specs';
import { BlockFieldNotice } from './BlockFieldNotice';
import { BlockTextField } from './BlockTextField';
import { BLOCK_EDITOR_PRESETS, type BlockEditorSurface } from './presets';

export interface ButtonBlockFieldsProps {
  surface: BlockEditorSurface;
  label: string;
  href: string;
  onLabelChange: (value: string) => void;
  onHrefChange: (value: string) => void;
  labelId?: string;
  hrefId?: string;
  /** Surface-specific extras, such as the composer's quick civic routes. */
  children?: ReactNode;
}

/**
 * The label and destination of a button block, for both surfaces.
 *
 * The publish-time link rule and its wording come from `block-field-specs`.
 * Quick destination links are a composer preset, passed as children, not a
 * second copy of the fields.
 */
export function ButtonBlockFields({
  surface,
  label,
  href,
  onLabelChange,
  onHrefChange,
  labelId,
  hrefId,
  children,
}: ButtonBlockFieldsProps) {
  const preset = BLOCK_EDITOR_PRESETS[surface];
  const hrefWarning = buttonHrefWarning(href);

  return (
    <>
      <div className={preset.fieldsClass}>
        <BlockTextField
          field="button-label"
          value={label}
          onChange={onLabelChange}
          surface={surface}
          id={labelId}
        />
        <BlockTextField
          field="button-destination"
          value={href}
          onChange={onHrefChange}
          surface={surface}
          id={hrefId}
        />
      </div>
      {hrefWarning ? (
        <BlockFieldNotice surface={surface} testId="block-link-warning" tone="error">
          {hrefWarning}
        </BlockFieldNotice>
      ) : null}
      {children}
    </>
  );
}
