'use client';

import {
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useLayoutEffect,
  useRef,
} from 'react';
import type { InlineFormatCommand } from '@/components/editor/inline-commands';
import { formatShortcutCommand } from '@/components/editor/inline-shortcuts';
import { stripTags } from '@/lib/blocks';
import {
  insertLineBreakAtSelection,
  pasteInlineAtSelection,
  rememberSelection,
} from '@/lib/rich-text-dom';

interface RichTextEditableProps {
  id?: string;
  value: string;
  onChange: (html: string, intent?: string | null) => void;
  ariaLabelledBy?: string;
  ariaLabel?: string;
  placeholder?: string;
  className?: string;
  minHeightClassName?: string;
  editorRef?: RefObject<HTMLDivElement | null>;
  dataListIndex?: number;
  onFormatShortcut?: (command: InlineFormatCommand) => void;
  onEnter?: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onBackspace?: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
}

/**
 * One uncontrolled `contentEditable` whose HTML is the value the block owns.
 *
 * React must not re-render `innerHTML` on every keystroke: that resets the
 * caret. The DOM is the live editing surface, and the sync effect runs only
 * when the parent value changes for a reason the editor did not emit — undo,
 * redo, a block swap or the raw-HTML toggle. The editor never keeps a second
 * copy of the HTML, so autosave, live preview and history all see the same
 * `block.html` they saw from the textarea.
 */
export function RichTextEditable({
  id,
  value,
  onChange,
  ariaLabelledBy,
  ariaLabel,
  placeholder,
  className,
  minHeightClassName = 'min-h-6',
  editorRef,
  dataListIndex,
  onFormatShortcut,
  onEnter,
  onBackspace,
}: RichTextEditableProps) {
  const localRef = useRef<HTMLDivElement | null>(null);
  const resolvedRef = editorRef ?? localRef;
  const lastValue = useRef<string | null>(null);
  const showPlaceholder = !stripTags(value).trim();

  useLayoutEffect(() => {
    const editor = resolvedRef.current;
    if (!editor) return;
    if (lastValue.current === value) return;
    lastValue.current = value;
    if (editor.innerHTML !== value) editor.innerHTML = value;
  }, [resolvedRef, value]);

  return (
    <div className="relative">
      {showPlaceholder && placeholder ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 truncate text-slate-400"
        >
          {placeholder}
        </span>
      ) : null}
      {/* biome-ignore lint/a11y/useSemanticElements: a contentEditable rich-text surface has no form-element equivalent, and role="textbox" is what gives it an accessible role. */}
      <div
        id={id}
        ref={resolvedRef}
        role="textbox"
        tabIndex={0}
        aria-multiline="true"
        aria-labelledby={ariaLabelledBy}
        aria-label={ariaLabel}
        aria-placeholder={placeholder}
        contentEditable
        suppressContentEditableWarning
        spellCheck
        data-list-index={dataListIndex}
        onInput={(event) => {
          rememberSelection(event.currentTarget);
          onChange(event.currentTarget.innerHTML);
        }}
        onKeyUp={(event) => rememberSelection(event.currentTarget)}
        onMouseUp={(event) => rememberSelection(event.currentTarget)}
        onBlur={(event) => rememberSelection(event.currentTarget)}
        onClick={(event) => {
          // A link is copy being edited, not a destination to follow.
          if ((event.target as HTMLElement).closest('a')) event.preventDefault();
        }}
        onKeyDown={(event) => {
          const shortcut = formatShortcutCommand(event.nativeEvent);
          if (shortcut) {
            event.preventDefault();
            onFormatShortcut?.(shortcut);
            return;
          }
          if (event.key === 'Backspace' && !event.nativeEvent.isComposing) {
            if (onBackspace) {
              onBackspace(event);
              if (event.defaultPrevented) return;
            }
          }
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            if (onEnter) {
              onEnter(event);
              return;
            }
            insertLineBreakAtSelection(event.currentTarget);
            onChange(event.currentTarget.innerHTML);
          }
        }}
        onPaste={(event) => {
          /*
           * The shared clipboard pipeline, not the browser's insertion. Pasting
           * formatted copy from a document used to flatten it to plain text;
           * pasting HTML without a handler kept tags the block cannot store.
           * `pasteInlineAtSelection` keeps the inline marks and the links the
           * publish sanitizer would keep, flattens block boundaries into
           * `<br><br>` because this surface is one inline run, and drops links
           * when the caret is inside an existing anchor.
           */
          event.preventDefault();
          const html = event.clipboardData?.getData('text/html') ?? '';
          const text = event.clipboardData?.getData('text/plain') ?? '';
          if (!html && !text) return;
          if (!pasteInlineAtSelection(event.currentTarget, { html, text })) return;
          rememberSelection(event.currentTarget);
          onChange(event.currentTarget.innerHTML);
        }}
        onDrop={(event) => {
          // Dropped HTML can contain tags the block model does not own; plain
          // paste is the supported path for imported copy.
          event.preventDefault();
        }}
        className={`cw-inline-editor relative z-10 outline-none ${minHeightClassName} ${className ?? ''}`.trim()}
      />
    </div>
  );
}
