'use client';

import {
  type ClipboardEvent as ReactClipboardEvent,
  type DragEvent as ReactDragEvent,
  type FocusEvent as ReactFocusEvent,
  type FormEvent as ReactFormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
} from 'react';
import {
  insertLineBreakAtSelection,
  pasteInlineAtSelection,
  rememberSelection,
} from '@/lib/rich-text-dom';
import type { InlineFormatCommand } from './inline-commands';
import { formatShortcutCommand } from './inline-shortcuts';

/** Direction of a table-cell Tab move. */
export type EditableTabDirection = 'forward' | 'backward';

export interface UseContentEditableBindingOptions {
  /** The stored value owned by the caller. */
  value: string;
  /**
   * Persist a DOM edit. `intent` is omitted for typing, paste and a soft line
   * break; the shared formatting and link controller passes `null` for its
   * discrete undo steps.
   */
  onChange: (html: string, intent?: string | null) => void;
  /** Read the persisted value from the live DOM. Defaults to `innerHTML`. */
  readValue?: (editor: HTMLElement) => string;
  /** Convert a stored value to DOM HTML before an external sync. Defaults to identity. */
  toDom?: (value: string) => string;
  /**
   * Runs after an input, paste or soft-line-break commit. A command that uses
   * the returned `commit` directly owns its own follow-up refresh.
   */
  onDomEdit?: (editor: HTMLElement) => void;
  /** Optional caller-owned ref for surfaces that read the editable elsewhere. */
  editorRef?: RefObject<HTMLDivElement | null>;
  id?: string;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  placeholder?: string;
  /** Defaults to true; table cells are single-line inputs. */
  multiline?: boolean;
  /** Extra classes for the editable, after the shared `cw-inline-editor` classes. */
  className?: string;
  dataListIndex?: number;
  /** Marks this editable for table-cell Tab/Shift+Tab navigation. */
  tableCell?: boolean;
  /** Single-line paste collapses block boundaries into spaces. */
  oneLine?: boolean;
  /** Shared Cmd/Ctrl+B, I, U and K shortcut dispatch. */
  onFormatShortcut?: (command: InlineFormatCommand) => void;
  /** Optional ARIA shortcut hint exposed on the editable. */
  ariaKeyShortcuts?: string;
  /** F10 before the browser default; return true when focus moved into a toolbar. */
  onFormatToolbarShortcut?: () => boolean;
  /** Enter after preventDefault. Default is a soft line break committed as an edit. */
  onEnter?: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  /** Backspace before the browser default; call preventDefault to consume it. */
  onBackspace?: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  /** Return true to consume Tab or Shift+Tab. */
  onTab?: (event: ReactKeyboardEvent<HTMLDivElement>, direction: EditableTabDirection) => boolean;
  onFocus?: (event: ReactFocusEvent<HTMLDivElement>) => void;
  onBlur?: (event: ReactFocusEvent<HTMLDivElement>) => void;
}

const identityHtml = (value: string) => value;
const readEditorHtml = (editor: HTMLElement) => editor.innerHTML;

/**
 * The one DOM binding for the shared inline `contentEditable` surfaces.
 *
 * The composer's rich-text editors and table cells both edit inline HTML from
 * an uncontrolled `contentEditable`. They used to copy the same lifecycle:
 * sync `innerHTML` only on external value changes so typing never resets the
 * caret, remember selection on each gesture, suppress link navigation and
 * dropped HTML, route paste through the shared allowlist, dispatch the shared
 * format shortcuts, and decide Enter/Backspace behavior. Keeping that contract
 * in one hook means a clipboard or shortcut fix reaches both surfaces together.
 * What stays per-surface is the model boundary (`readValue`/`toDom`), the
 * keyboard extras (list split, table blur/Tab) and the toolbar/selection-format
 * subscriptions.
 */
export function useContentEditableBinding({
  value,
  onChange,
  readValue = readEditorHtml,
  toDom = identityHtml,
  onDomEdit,
  editorRef,
  id,
  ariaLabel,
  ariaLabelledBy,
  placeholder,
  multiline = true,
  className,
  dataListIndex,
  tableCell = false,
  oneLine = false,
  onFormatShortcut,
  ariaKeyShortcuts,
  onFormatToolbarShortcut,
  onEnter,
  onBackspace,
  onTab,
  onFocus,
  onBlur,
}: UseContentEditableBindingOptions) {
  const localRef = useRef<HTMLDivElement | null>(null);
  const resolvedRef = editorRef ?? localRef;
  const lastValue = useRef<string | null>(null);

  /*
   * React must not rewrite `innerHTML` on every keystroke: that resets the
   * caret. This runs only when the parent value changes for a reason the
   * editor did not emit — undo, redo, a block swap or the raw-HTML toggle.
   */
  useLayoutEffect(() => {
    const editor = resolvedRef.current;
    if (!editor) return;
    if (lastValue.current === value) return;
    lastValue.current = value;
    const next = toDom(value);
    if (editor.innerHTML !== next) editor.innerHTML = next;
  }, [resolvedRef, toDom, value]);

  const commit = useCallback(
    (editor: HTMLElement, intent?: string | null) => {
      const html = readValue(editor);
      lastValue.current = html;
      if (intent === undefined) onChange(html);
      else onChange(html, intent);
    },
    [onChange, readValue]
  );

  const commitDomEdit = useCallback(
    (editor: HTMLElement) => {
      commit(editor);
      onDomEdit?.(editor);
    },
    [commit, onDomEdit]
  );

  const editableProps = {
    id,
    ref: resolvedRef,
    role: 'textbox' as const,
    tabIndex: 0,
    'aria-multiline': multiline,
    'aria-labelledby': ariaLabelledBy,
    'aria-label': ariaLabel,
    'aria-placeholder': placeholder,
    'aria-keyshortcuts': ariaKeyShortcuts,
    contentEditable: true,
    suppressContentEditableWarning: true,
    spellCheck: true,
    'data-list-index': dataListIndex,
    'data-editor-table-cell': tableCell ? '' : undefined,
    onInput: (event: ReactFormEvent<HTMLDivElement>) => {
      rememberSelection(event.currentTarget);
      commitDomEdit(event.currentTarget);
    },
    onKeyUp: (event: ReactKeyboardEvent<HTMLDivElement>) => {
      rememberSelection(event.currentTarget);
    },
    onMouseUp: (event: ReactMouseEvent<HTMLDivElement>) => {
      rememberSelection(event.currentTarget);
    },
    onFocus: (event: ReactFocusEvent<HTMLDivElement>) => {
      rememberSelection(event.currentTarget);
      onFocus?.(event);
    },
    onBlur: (event: ReactFocusEvent<HTMLDivElement>) => {
      rememberSelection(event.currentTarget);
      onBlur?.(event);
    },
    onClick: (event: ReactMouseEvent<HTMLDivElement>) => {
      // A link is copy being edited, not a destination to follow.
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('a')) event.preventDefault();
    },
    onKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => {
      const shortcut = formatShortcutCommand(event.nativeEvent);
      if (shortcut) {
        // Every shared chord routes through the same range engine and is
        // consumed, so the browser never inserts native markup.
        event.preventDefault();
        onFormatShortcut?.(shortcut);
        return;
      }
      if (
        event.key === 'F10' &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.shiftKey &&
        !event.nativeEvent.isComposing &&
        onFormatToolbarShortcut?.()
      ) {
        event.preventDefault();
        return;
      }
      if (
        event.key === 'Tab' &&
        !event.nativeEvent.isComposing &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.metaKey
      ) {
        const direction: EditableTabDirection = event.shiftKey ? 'backward' : 'forward';
        if (onTab?.(event, direction)) {
          event.preventDefault();
          return;
        }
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
        const editor = event.currentTarget;
        insertLineBreakAtSelection(editor);
        commitDomEdit(editor);
      }
    },
    onPaste: (event: ReactClipboardEvent<HTMLDivElement>) => {
      /*
       * Use the shared clipboard pipeline, never the browser's insertion.
       * `pasteInlineAtSelection` keeps the inline marks and links the publish
       * sanitizer would keep and drops links when the caret is inside an
       * existing anchor; a single-line surface also flattens block boundaries.
       */
      event.preventDefault();
      const editor = event.currentTarget;
      const html = event.clipboardData?.getData('text/html') ?? '';
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (!html && !text) return;
      if (!pasteInlineAtSelection(editor, { html, text }, { oneLine })) return;
      rememberSelection(editor);
      commitDomEdit(editor);
    },
    onDrop: (event: ReactDragEvent<HTMLDivElement>) => {
      // Dropped HTML can carry tags the model does not own; paste is the path.
      event.preventDefault();
    },
    className: `cw-inline-editor relative z-10 outline-none ${className ?? ''}`.trim(),
  };

  return { commit, editableProps };
}

export type ContentEditableBinding = ReturnType<typeof useContentEditableBinding>;
