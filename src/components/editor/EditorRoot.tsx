'use client';

import { type ReactNode, useRef } from 'react';
import { EditorContext, type EditorVariant, useEditorContext } from './editor-context';
import { useEditorSurface } from './use-editor-surface';

type EditorRootProps = {
  children: ReactNode;
  value: string;
  onChange: (next: string) => void;
  variant?: EditorVariant;
  /** Reader-visible ceiling; omit for an uncapped field. */
  maxGraphemes?: number;
  disabled?: boolean;
  /** Stable id for the label/textarea pair. Generated when omitted. */
  id?: string;
  /** Increment to clear a refusal after an external replacement. */
  noticeKey?: number;
  /** Measure this transformed text (for markup-stripped fields). */
  measure?: (value: string) => string;
  className?: string;
};

/**
 * The shared controlled surface for plain prose and outbound email.
 *
 * It owns the three things every plain editorial field kept reimplementing:
 * grapheme-aware refusal (never truncate a middle insertion), caret restoration
 * after a refused edit, and selection preservation when a toolbar button takes
 * focus. A single-line field uses `Editor.Field`, which applies the same rules
 * to an `<input>` through the same core hook.
 */
export function EditorRoot({
  children,
  value,
  onChange,
  variant = 'plain',
  maxGraphemes,
  disabled = false,
  id,
  noticeKey,
  measure,
  className,
}: EditorRootProps) {
  const elementRef = useRef<HTMLTextAreaElement | null>(null);
  const surface = useEditorSurface({
    value,
    onChange,
    maxGraphemes,
    id,
    idPrefix: 'editor',
    elementRef,
    noticeKey,
    measure,
  });

  return (
    <EditorContext.Provider
      value={{
        id: surface.editorId,
        value,
        variant,
        count: surface.count,
        maxGraphemes,
        limitNotice: surface.limitNotice,
        limitNoticeId: surface.limitNoticeId,
        disabled,
        textareaRef: elementRef,
        commit: surface.commit,
        insertEmoji: surface.insertEmoji,
        captureSelection: surface.captureSelection,
      }}
    >
      <div className={className}>{children}</div>
    </EditorContext.Provider>
  );
}

type EditorContentProps = {
  rows?: number;
  placeholder?: string;
  required?: boolean;
  minLength?: number;
  name?: string;
  /** Overrides the root's disabled state when true. */
  disabled?: boolean;
  className?: string;
  describedBy?: string;
  'aria-label'?: string;
};

/**
 * The only plain/email textarea in the family. It deliberately has no
 * `maxLength`: the browser's counter is UTF-16 and would split a family emoji,
 * while the root measures reader-visible graphemes.
 */
export function EditorContent({
  rows = 4,
  placeholder,
  required = false,
  minLength,
  name,
  disabled = false,
  className,
  describedBy,
  'aria-label': ariaLabel,
}: EditorContentProps) {
  const context = useEditorContext();
  const isDisabled = disabled || context.disabled;
  const description =
    [describedBy, context.limitNotice ? context.limitNoticeId : null]
      .filter((value): value is string => Boolean(value))
      .join(' ') || undefined;

  return (
    <>
      <textarea
        ref={context.textareaRef}
        id={context.id}
        value={context.value}
        onChange={(event) => {
          // Do not capture here: the caret has already moved to the end of the
          // rejected value. The selection the author was editing is captured on
          // keydown/select/click/paste, before the browser changes it.
          context.commit(event.target.value);
        }}
        onSelect={(event) => context.captureSelection(event.currentTarget)}
        onFocus={(event) => context.captureSelection(event.currentTarget)}
        onClick={(event) => context.captureSelection(event.currentTarget)}
        onKeyDown={(event) => context.captureSelection(event.currentTarget)}
        onKeyUp={(event) => context.captureSelection(event.currentTarget)}
        onPaste={(event) => context.captureSelection(event.currentTarget)}
        rows={rows}
        placeholder={placeholder}
        required={required}
        minLength={minLength}
        name={name}
        disabled={isDisabled}
        aria-label={ariaLabel}
        aria-describedby={description}
        aria-invalid={context.limitNotice ? true : undefined}
        data-editor-variant={context.variant}
        className={
          className ??
          'w-full resize-y rounded-xl border border-border bg-background px-3.5 py-2.5 text-sm font-medium leading-relaxed transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30'
        }
      />
      {context.limitNotice ? (
        <p
          id={context.limitNoticeId}
          role="status"
          className="mt-1 text-[10px] font-bold leading-relaxed text-amber-700 dark:text-amber-300"
        >
          {context.limitNotice}
        </p>
      ) : null}
    </>
  );
}
