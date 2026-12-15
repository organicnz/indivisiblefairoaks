'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useEscapeLayer } from '@/components/ui/useEscapeLayer';
import { stripTags } from '@/lib/blocks';
import { inlineHtmlFromElement, inlineHtmlFromStored } from '@/lib/blocks/paste';
import {
  currentLinkHref,
  focusRange,
  insertLinkAtSelection,
  insertTextAtSelection,
  linkInsertionRefusal,
  pasteInlineAtSelection,
  rangeAtEnd,
  rememberSelection,
  selectionRangeInEditor,
  unlinkSelection,
} from '@/lib/rich-text-dom';
import {
  applyInlineFormat,
  EMPTY_SELECTION_FORMAT,
  readSelectionFormat,
  type SelectionFormat,
} from '@/lib/rich-text-format';
import { isInsideEditorEmojiPicker } from './EditorEmojiPicker';
import { EditorInlineToolbar } from './EditorInlineToolbar';
import { LinkEntryDialog, useLinkEntryDialog } from './EditorLinkDialog';
import type { InlineFormatCommand } from './inline-commands';
import { formatShortcutCommand } from './inline-shortcuts';

const CELL_COMMANDS = ['bold', 'italic', 'link'] as const;
const CELL_COMMANDS_WITH_UNLINK = ['bold', 'italic', 'link', 'unlink'] as const;
const CELL_SHORTCUT_COMMANDS: ReadonlySet<InlineFormatCommand> = new Set(CELL_COMMANDS);

function isTextCommand(command: InlineFormatCommand): command is 'bold' | 'italic' {
  return command === 'bold' || command === 'italic';
}

export interface EditorTableCellProps {
  /** The cell's stored inline HTML. */
  value: string;
  /**
   * The normalized inline HTML after an edit. Empty when the copy is gone.
   * `intent` is `null` for a programmatic action (emoji, format, link) so the
   * owning surface records it as its own undo step; omitted for typing.
   */
  onChange: (html: string, intent?: string | null) => void;
  /** The cell's place in the table, e.g. "Row 2 column 1". */
  ariaLabel: string;
  /** Hint shown while the cell is empty, such as an empty column heading. */
  placeholder?: string;
  /** The placeholder's colour, which follows the surface's palette. */
  placeholderClassName?: string;
  /** Classes for the editable itself, so each surface keeps its own chrome. */
  className?: string;
  /** Classes for the wrapper that owns the cell's focus and its toolbar. */
  wrapperClassName?: string;
}

/**
 * One table cell as a rich-text surface.
 *
 * Table cells store inline HTML, but both table editors used a plain `<input>`
 * and wrote its text back — so opening a cell that held `<strong>`, `<em>` or a
 * link and typing in it silently dropped the formatting. The cell now edits the
 * same inline vocabulary the parser and serializer use: bold, italic and a
 * trusted link survive a render → edit → serialize round trip, and paste runs
 * through the shared clipboard allowlist instead of inserting raw markup.
 *
 * The component is shared by the post/newsletter inline editor and the
 * newsletter composer, so the two cannot drift on what a cell can hold.
 */
export function EditorTableCell({
  value,
  onChange,
  ariaLabel,
  placeholder,
  placeholderClassName,
  className,
  wrapperClassName,
}: EditorTableCellProps) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastValue = useRef<string | null>(null);
  const [focused, setFocused] = useState(false);
  const [format, setFormat] = useState<SelectionFormat>(EMPTY_SELECTION_FORMAT);
  // Escape leaves the cell and its formatting toolbar, not the bulletin dialog
  // around the table. Radix claims the key at document capture, so the cell
  // claims it at window capture while any part of the cell holds focus.
  useEscapeLayer(focused, wrapperRef, () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && wrapperRef.current?.contains(active)) active.blur();
    setFocused(false);
  });

  const commit = useCallback(
    (editor: HTMLElement, intent?: string | null) => {
      const html = inlineHtmlFromElement(editor);
      lastValue.current = html;
      onChange(html, intent);
      setFormat(readSelectionFormat(editor));
    },
    [onChange]
  );

  /*
   * React must not rewrite `innerHTML` on every keystroke: that resets the
   * caret. The sync runs only when the parent value changes for a reason this
   * editor did not emit — undo, redo, a block swap or an external restore.
   */
  useLayoutEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (lastValue.current === value) return;
    lastValue.current = value;
    const next = inlineHtmlFromStored(value);
    if (editor.innerHTML !== next) editor.innerHTML = next;
  }, [value]);

  useEffect(() => {
    if (!focused) return;
    const sync = () => {
      const editor = editorRef.current;
      if (editor) setFormat(readSelectionFormat(editor));
    };
    /*
     * Focus can leave from a toolbar button, where the editable has already
     * blurred, so the editable's own blur cannot see the departure. A focus
     * outside the cell hides the toolbar wherever the writer went next.
     */
    const hideWhenFocusLeaves = (event: FocusEvent) => {
      const wrapper = wrapperRef.current;
      if (!wrapper) return;
      // The shared emoji picker is portalled to the body so a scroller cannot
      // clip it. Choosing an emoji is still an edit in this cell.
      const target = event.target;
      if (isInsideEditorEmojiPicker(target)) return;
      if (!wrapper.contains(target as Node)) setFocused(false);
    };
    document.addEventListener('selectionchange', sync);
    document.addEventListener('focusin', hideWhenFocusLeaves);
    return () => {
      document.removeEventListener('selectionchange', sync);
      document.removeEventListener('focusin', hideWhenFocusLeaves);
    };
  }, [focused]);

  const linkEntry = useLinkEntryDialog<{ editor: HTMLElement; range: Range }>({
    onConfirm: (target, context) => {
      if (!context.editor.isConnected) {
        return { ok: false, reason: 'The table cell is no longer on the page.', keepOpen: false };
      }
      const refusal = linkInsertionRefusal(context.editor, context.range);
      if (refusal) return { ok: false, reason: refusal };
      insertLinkAtSelection(context.editor, target.href, context.range);
      commit(context.editor, null);
      return { ok: true };
    },
    onCancel: (context) => {
      if (!context.editor.isConnected) return;
      focusRange(context.editor, context.range);
      setFormat(readSelectionFormat(context.editor));
    },
  });
  const openLinkEntry = linkEntry.open;

  const openLink = useCallback(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const range = (selectionRangeInEditor(editor) ?? rangeAtEnd(editor)).cloneRange();
    openLinkEntry({ editor, range }, { href: currentLinkHref(editor, range) });
  }, [openLinkEntry]);

  const handleCommand = useCallback(
    (command: InlineFormatCommand) => {
      const editor = editorRef.current;
      if (!editor) return;
      if (command === 'link') {
        openLink();
        return;
      }
      if (command === 'unlink') {
        if (!unlinkSelection(editor)) return;
        commit(editor, null);
        return;
      }
      if (!isTextCommand(command)) return;
      applyInlineFormat(editor, command);
      commit(editor, null);
    },
    [commit, openLink]
  );

  const insertEmoji = useCallback(
    (emoji: string): boolean => {
      const editor = editorRef.current;
      if (!editor) return false;
      if (!insertTextAtSelection(editor, emoji)) return false;
      commit(editor, null);
      return true;
    },
    [commit]
  );

  const commands = format.link ? CELL_COMMANDS_WITH_UNLINK : CELL_COMMANDS;
  const activeCommands = [...format.commands, ...(format.link ? (['link'] as const) : [])];
  const showPlaceholder = Boolean(placeholder) && stripTags(value).trim().length === 0;

  return (
    <div ref={wrapperRef} className={`relative ${wrapperClassName ?? ''}`.trim()}>
      {showPlaceholder ? (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-2 z-0 flex items-center truncate text-xs ${placeholderClassName ?? ''}`.trim()}
        >
          {placeholder}
        </span>
      ) : null}
      {/* biome-ignore lint/a11y/useSemanticElements: a contentEditable cell has no form-element equivalent; role="textbox" gives it the accessible role. */}
      <div
        ref={editorRef}
        role="textbox"
        tabIndex={0}
        aria-multiline="false"
        aria-label={ariaLabel}
        aria-placeholder={placeholder}
        contentEditable
        suppressContentEditableWarning
        spellCheck
        onFocus={(event) => {
          setFocused(true);
          rememberSelection(event.currentTarget);
          setFormat(readSelectionFormat(event.currentTarget));
        }}
        onBlur={(event) => {
          rememberSelection(event.currentTarget);
          /*
           * The toolbar is inside this cell, so focus moving from the editable
           * to a format button is still the cell's focus. Owning it on the
           * editable alone unmounted the only controls a keyboard user could
           * reach; ask the wrapper after the move instead.
           */
          const wrapper = wrapperRef.current;
          queueMicrotask(() => {
            if (!wrapper) return;
            const active = document.activeElement;
            // The shared emoji picker is portalled to the body; searching in
            // it is still an edit in this cell, so the toolbar must stay up.
            if (isInsideEditorEmojiPicker(active)) return;
            if (!wrapper.contains(active)) setFocused(false);
          });
        }}
        onInput={(event) => commit(event.currentTarget)}
        onKeyUp={(event) => rememberSelection(event.currentTarget)}
        onMouseUp={(event) => rememberSelection(event.currentTarget)}
        onClick={(event) => {
          // A link is copy being edited, not a destination to follow.
          if ((event.target as HTMLElement).closest('a')) event.preventDefault();
        }}
        onKeyDown={(event) => {
          const shortcut = formatShortcutCommand(event.nativeEvent);
          if (shortcut) {
            // Consume every recognized chord, even one this cell cannot store:
            // falling through would let the browser's native editing command
            // insert a mark outside the cell's serializable vocabulary.
            event.preventDefault();
            if (CELL_SHORTCUT_COMMANDS.has(shortcut)) handleCommand(shortcut);
            return;
          }
          if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        onPaste={(event) => {
          event.preventDefault();
          const editor = event.currentTarget;
          const html = event.clipboardData?.getData('text/html') ?? '';
          const text = event.clipboardData?.getData('text/plain') ?? '';
          if (!html && !text) return;
          if (!pasteInlineAtSelection(editor, { html, text }, { oneLine: true })) return;
          rememberSelection(editor);
          commit(editor);
        }}
        onDrop={(event) => {
          // Dropped HTML can carry tags a cell cannot store; paste is the path.
          event.preventDefault();
        }}
        className={`cw-inline-editor relative z-10 outline-none ${className ?? ''}`.trim()}
      />
      {/* In flow, not floating: the table scroller clips an absolutely placed
          toolbar, which is exactly where the first row's controls would sit. */}
      {focused ? (
        <div className="mt-1 rounded-lg bg-slate-900 p-0.5 shadow-lg">
          <EditorInlineToolbar
            variant="pill"
            commands={commands}
            activeCommands={activeCommands}
            onCommand={handleCommand}
            onInsertEmoji={insertEmoji}
            label="Cell formatting"
          />
        </div>
      ) : null}
      {linkEntry.isOpen ? (
        <LinkEntryDialog
          controller={linkEntry}
          presentation="modal"
          title="Cell link"
          insertLabel="Add link"
          updateLabel="Update link"
        />
      ) : null}
    </div>
  );
}
