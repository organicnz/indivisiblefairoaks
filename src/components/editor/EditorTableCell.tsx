'use client';

import { useEffect, useRef, useState } from 'react';
import { useEscapeLayer } from '@/components/ui/useEscapeLayer';
import { stripTags } from '@/lib/blocks';
import { inlineHtmlFromElement, inlineHtmlFromStored } from '@/lib/blocks/paste';
import { rememberSelection } from '@/lib/rich-text-dom';
import { moveTableCellFocus } from './blocks/table/table-cell-navigation';
import { isInsideEditorEmojiPicker } from './EditorEmojiPicker';
import { EditorInlineToolbar } from './EditorInlineToolbar';
import { LinkEntryDialog } from './EditorLinkDialog';
import type { InlineFormatCommand } from './inline-commands';
import { useContentEditableBinding } from './useContentEditableBinding';
import { useInlineFormatController } from './useInlineFormatController';
import { useSelectionFormat } from './useSelectionFormat';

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
 * The cell edits the same inline vocabulary the parser and serializer use: every
 * allowed mark (bold, italic, underline, strikethrough, inline code and
 * highlight) and a trusted link survive a render → edit → serialize round trip.
 * Its DOM behavior — external sync, selection memory, link-click/drop
 * suppression, paste allowlist, shortcut dispatch and Enter/Tab handling — comes
 * from the shared `useContentEditableBinding`; its toolbar and commands come
 * from the shared registry and controller. Tab and Shift+Tab walk to the next or
 * previous adjacent cell when no table control lies between, and F10 focuses
 * the cell formatting toolbar.
 *
 * The component is shared by the post/newsletter inline editor and the
 * newsletter composer, so the two cannot drift on what a cell can hold or how
 * it behaves.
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
  const applyCommandRef = useRef<(command: InlineFormatCommand) => void>(() => {});
  const [focused, setFocused] = useState(false);
  const { format, refresh: syncFormat } = useSelectionFormat({
    getEditor: () => editorRef.current,
    enabled: focused,
    signals: 'element',
    onGesture: rememberSelection,
    shouldSync: (editor) => editor !== null,
  });
  // Escape leaves the cell and its formatting toolbar, not the bulletin dialog
  // around the table. Radix claims the key at document capture, so the cell
  // claims it at window capture while any part of the cell holds focus.
  useEscapeLayer(focused, wrapperRef, () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement && wrapperRef.current?.contains(active)) active.blur();
    setFocused(false);
  });

  const binding = useContentEditableBinding({
    value,
    onChange,
    editorRef,
    readValue: inlineHtmlFromElement,
    toDom: inlineHtmlFromStored,
    onDomEdit: syncFormat,
    ariaLabel,
    placeholder,
    multiline: false,
    className,
    tableCell: true,
    oneLine: true,
    ariaKeyShortcuts: 'F10',
    onFormatShortcut: (command) => applyCommandRef.current(command),
    onFormatToolbarShortcut: focusFormattingToolbar,
    onEnter: (event) => event.currentTarget.blur(),
    onTab: (event, direction) => moveTableCellFocus(event.currentTarget, direction),
    onFocus: (event) => {
      setFocused(true);
      syncFormat(event.currentTarget);
    },
    onBlur: () => {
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
    },
  });

  useEffect(() => {
    if (!focused) return;
    /*
     * Focus can leave from a toolbar button, where the editable has already
     * blurred, so the editable's own blur cannot see the departure. A focus
     * outside the cell hides the toolbar wherever the writer went next. The
     * selection-format subscription is owned by `useSelectionFormat`.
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
    document.addEventListener('focusin', hideWhenFocusLeaves);
    return () => document.removeEventListener('focusin', hideWhenFocusLeaves);
  }, [focused]);

  const { surfaceState, applyCommand, insertEmoji, onEmojiOpenChange, linkEntry } =
    useInlineFormatController({
      surface: 'table',
      format,
      getEditor: () => editorRef.current,
      onCommit: binding.commit,
      refresh: syncFormat,
      unavailable: { reason: 'The table cell is no longer on the page.', keepOpen: false },
    });
  applyCommandRef.current = applyCommand;
  const showPlaceholder = Boolean(placeholder) && stripTags(value).trim().length === 0;

  function focusFormattingToolbar(): boolean {
    const toolbar = wrapperRef.current?.querySelector<HTMLElement>('[role="toolbar"]');
    const target =
      toolbar?.querySelector<HTMLElement>('button[tabindex="0"]:not([disabled])') ??
      toolbar?.querySelector<HTMLElement>('button:not([disabled])');
    if (!target) return false;
    target.focus();
    return true;
  }

  return (
    <div
      ref={wrapperRef}
      data-editor-table-cell-wrapper=""
      className={`relative ${wrapperClassName ?? ''}`.trim()}
    >
      {showPlaceholder ? (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-y-0 left-2 z-0 flex items-center truncate text-xs ${placeholderClassName ?? ''}`.trim()}
        >
          {placeholder}
        </span>
      ) : null}
      <div {...binding.editableProps} />
      {/* In flow, not floating: the table scroller clips an absolutely placed
          toolbar, which is exactly where the first row's controls would sit. */}
      {focused ? (
        <div className="mt-1 rounded-lg bg-slate-900 p-0.5 shadow-lg">
          <EditorInlineToolbar
            variant="pill"
            commands={surfaceState.commands}
            activeCommands={surfaceState.activeCommands}
            onCommand={applyCommand}
            onInsertEmoji={insertEmoji}
            onEmojiOpenChange={onEmojiOpenChange}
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
