'use client';

import { useId } from 'react';
import { BLOCK_TEXT_FIELD_SPECS, type BlockTextFieldName } from '../block-field-specs';
import { BLOCK_EDITOR_PRESETS, type BlockEditorSurface } from './presets';

export interface BlockTextFieldProps {
  field: BlockTextFieldName;
  value: string;
  onChange: (value: string) => void;
  surface: BlockEditorSurface;
  /** The caller's label target, when it has one. */
  id?: string;
  className?: string;
}

/**
 * One text field for every block surface.
 *
 * The field name chooses the copy and placeholder from `block-field-specs`;
 * the surface chooses presentation only. A caller cannot pair a field with
 * another field's copy, and the inline editor cannot drift from the inspector.
 */
export function BlockTextField({
  field,
  value,
  onChange,
  surface,
  id: explicitId,
  className,
}: BlockTextFieldProps) {
  const generatedId = useId();
  const id = explicitId ?? generatedId;
  const config = BLOCK_TEXT_FIELD_SPECS[field];
  const preset = BLOCK_EDITOR_PRESETS[surface];
  const label = surface === 'inspector' ? config.inspectorLabel : config.label;
  const placeholder = surface === 'inspector' ? config.inspectorPlaceholder : config.placeholder;

  return (
    <label
      data-testid="block-text-field"
      data-field={field}
      data-surface={surface}
      htmlFor={id}
      className={className ? `${preset.labelClass} ${className}` : preset.labelClass}
    >
      {label}
      <input
        id={id}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className={preset.inputClass}
      />
    </label>
  );
}
