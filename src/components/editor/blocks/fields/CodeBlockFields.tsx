'use client';

import { useId } from 'react';
import { BLOCK_EDITOR_PRESETS, type BlockEditorSurface } from './presets';

export interface CodeBlockFieldsProps {
  surface: BlockEditorSurface;
  value: string;
  onChange: (value: string) => void;
  id?: string;
}

/**
 * The code textarea for both surfaces.
 *
 * A code block is one plain-text value and one control. The inspector shows a
 * visible label; the inline row uses its accessible name because the row
 * already carries its block-type menu.
 */
export function CodeBlockFields({ surface, value, onChange, id }: CodeBlockFieldsProps) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const preset = BLOCK_EDITOR_PRESETS[surface];

  return (
    <>
      {surface === 'inspector' ? (
        <label htmlFor={fieldId} className="block text-slate-300 font-bold">
          Code Snippet
        </label>
      ) : null}
      <textarea
        id={fieldId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={surface === 'inspector' ? 6 : 4}
        spellCheck={false}
        aria-label={surface === 'inline' ? 'Code block content' : undefined}
        placeholder={surface === 'inspector' ? "console.log('Civic action');" : undefined}
        className={preset.codeInputClass}
      />
    </>
  );
}
