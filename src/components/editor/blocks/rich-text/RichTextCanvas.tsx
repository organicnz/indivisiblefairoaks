'use client';

import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { RICH_TEXT_PRESETS, type RichTextSurface } from './presets';

export interface RichTextCanvasProps {
  surface: RichTextSurface;
  value?: string;
  onChange?: (html: string) => void;
  toolbar: ReactNode;
  editable: ReactNode;
  label?: string;
  labelId?: string;
  id?: string;
  raw?: boolean;
  rawRows?: number;
  rawAriaLabel?: string;
  headerAction?: ReactNode;
  stats?: ReactNode;
  rootProps?: Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children'> & {
    ref?: Ref<HTMLDivElement>;
  };
  className?: string;
}

/**
 * The one rich-text presentation for the inline document and the inspector.
 *
 * Both surfaces use the same header, toolbar strip, edit frame and optional
 * footer. A preset selects the chrome. The toolbar and the contentEditable are
 * passed in because the inline surface must attach the block document's region
 * and shared block link dialog, while the inspector owns a raw-HTML escape hatch.
 * Those are explicitly named slots, not two copies of the frame.
 */
export function RichTextCanvas({
  surface,
  value,
  onChange,
  toolbar,
  editable,
  label,
  labelId,
  id,
  raw = false,
  rawRows = 6,
  rawAriaLabel,
  headerAction,
  stats,
  rootProps,
  className,
}: RichTextCanvasProps) {
  const preset = RICH_TEXT_PRESETS[surface];
  const rootClassName = [preset.root, className].filter(Boolean).join(' ');

  return (
    <div
      {...rootProps}
      data-testid="rich-text-canvas"
      data-surface={surface}
      className={rootClassName}
    >
      {label ? (
        <div className={preset.header}>
          <span id={labelId} className={preset.label}>
            {label}
          </span>
          {headerAction}
        </div>
      ) : null}

      {raw ? (
        <textarea
          id={id}
          aria-label={rawAriaLabel ?? `${label ?? 'Editor'} as HTML`}
          rows={rawRows}
          value={value ?? ''}
          onChange={(event) => onChange?.(event.target.value)}
          spellCheck={false}
          className={preset.raw}
        />
      ) : (
        <div className={preset.frame}>
          {toolbar}
          <div className={preset.body}>{editable}</div>
        </div>
      )}

      {stats ? <p className={preset.stats}>{stats}</p> : null}
    </div>
  );
}
