'use client';

import { type ReactNode, type RefObject, useRef } from 'react';
import { cn } from '@/lib/utils';
import { EditorEmojiPicker } from './EditorEmojiPicker';
import { useEditorSurface } from './use-editor-surface';

type EditorFieldProps = {
  /** Omit when the caller renders its own associated label/header. */
  label?: string;
  value: string;
  onChange: (next: string) => void;
  maxGraphemes?: number;
  /** The shared picker is on unless a caller explicitly declines it. */
  emoji?: boolean;
  id?: string;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  help?: ReactNode;
  className?: string;
  inputClassName?: string;
  labelClassName?: string;
  /** Let a caller render its own SERP-budget count instead. */
  showCount?: boolean;
  /** Focus target for a parent that already owns the visible header. */
  inputRef?: RefObject<HTMLInputElement | null>;
};

/**
 * The single-line counterpart to `Editor.Root`: outbound email subjects (and
 * other one-line editorial fields) get the same emoji picker, grapheme count,
 * refusal and caret restoration as the textareas. It is an `<input>`, not a
 * fledgling rich-text editor; subjects are plain text by contract.
 */
export function EditorField({
  label,
  value,
  onChange,
  maxGraphemes,
  emoji = true,
  id,
  required = false,
  disabled = false,
  placeholder,
  help,
  className,
  inputClassName,
  labelClassName,
  showCount = true,
  inputRef,
}: EditorFieldProps) {
  const inputRefLocal = useRef<HTMLInputElement>(null);
  const surface = useEditorSurface({
    value,
    onChange,
    maxGraphemes,
    id,
    idPrefix: 'editor-field',
    elementRef: inputRefLocal,
  });
  const helpId = `${surface.editorId}-help`;

  const description =
    [help ? helpId : null, surface.limitNotice ? surface.limitNoticeId : null]
      .filter((part): part is string => Boolean(part))
      .join(' ') || undefined;

  return (
    <div className={className}>
      {label ? (
        <label
          htmlFor={surface.editorId}
          className={
            labelClassName ??
            'block text-[11px] font-black uppercase tracking-wider text-muted-foreground mb-1'
          }
        >
          {label}
        </label>
      ) : null}
      <div className="flex items-start gap-2">
        <input
          ref={(node) => {
            inputRefLocal.current = node;
            if (inputRef) inputRef.current = node;
          }}
          id={surface.editorId}
          type="text"
          value={value}
          required={required}
          disabled={disabled}
          placeholder={placeholder}
          aria-describedby={description}
          aria-invalid={surface.limitNotice ? true : undefined}
          onChange={(event) => surface.commit(event.target.value)}
          onSelect={(event) => surface.captureSelection(event.currentTarget)}
          onFocus={(event) => surface.captureSelection(event.currentTarget)}
          onClick={(event) => surface.captureSelection(event.currentTarget)}
          onKeyDown={(event) => surface.captureSelection(event.currentTarget)}
          onKeyUp={(event) => surface.captureSelection(event.currentTarget)}
          onPaste={(event) => surface.captureSelection(event.currentTarget)}
          className={cn(
            'min-w-0 flex-1 rounded-xl border border-border px-4 py-2.5 text-sm text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 disabled:bg-surface-muted disabled:text-muted-foreground',
            inputClassName
          )}
        />
        {emoji ? <EditorEmojiPicker onSelect={surface.insertEmoji} disabled={disabled} /> : null}
      </div>
      {showCount ? (
        <div className="mt-1 flex items-start justify-between gap-3">
          {help ? (
            <p
              id={helpId}
              className="min-w-0 flex-1 text-[10px] leading-relaxed text-muted-foreground"
            >
              {help}
            </p>
          ) : (
            <span />
          )}
          <span className="shrink-0 font-mono text-[10px] font-bold tabular-nums text-muted-foreground">
            {surface.count}
            {maxGraphemes !== undefined ? `/${maxGraphemes}` : ''}
          </span>
        </div>
      ) : help ? (
        <p id={helpId} className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
          {help}
        </p>
      ) : null}
      {surface.limitNotice ? (
        <p
          id={surface.limitNoticeId}
          role="status"
          className="mt-1 text-[10px] font-bold leading-relaxed text-amber-700 dark:text-amber-300"
        >
          {surface.limitNotice}
        </p>
      ) : null}
    </div>
  );
}
