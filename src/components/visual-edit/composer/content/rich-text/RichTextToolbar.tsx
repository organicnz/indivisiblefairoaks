'use client';

import { useEffect, useMemo, useRef } from 'react';
import { Editor } from '@/components/editor';
import type { InlineFormatCommand } from '@/components/editor/inline-commands';
import { useInlineFormatController } from '@/components/editor/useInlineFormatController';
import { useSelectionFormat } from '@/components/editor/useSelectionFormat';

/** The imperative actions a toolbar offers to the editor it formats. */
export interface RichTextActions {
  applyCommand: (command: InlineFormatCommand) => void;
}

/** A stable ref the toolbar fills, so keyboard shortcuts can use the same path. */
export interface RichTextActionsRef {
  current: RichTextActions | null;
}

interface RichTextToolbarProps {
  getEditor: () => HTMLElement | null;
  /**
   * Receives the editor the command ran in, so a list can commit the right
   * item. Toolbar commands pass `null` as the intent: they are discrete undo
   * steps, never part of the typing burst before them.
   */
  onCommit: (editor: HTMLElement, intent?: string | null) => void;
  actionsRef?: RichTextActionsRef;
  className?: string;
}

/**
 * Only the editor owns the composer toolbar's selection state. While the link
 * dialog (or the raw-HTML field) has focus, re-reading the editor's last range
 * would re-render the controlled link input and erase the URL the writer is
 * typing. The dialog's own commit and cancel paths refresh explicitly, so
 * skipping signal-driven reads there loses nothing.
 *
 * `body` is not a field: jsdom keeps focus there after a programmatic range,
 * so the selection itself decides in that case.
 */
function composerSelectionIsCurrent(editor: HTMLElement | null): boolean {
  if (!editor) return false;
  const active = document.activeElement;
  const fieldFocus =
    active instanceof HTMLElement &&
    active !== editor &&
    !editor.contains(active) &&
    active !== document.body &&
    active !== document.documentElement;
  const selection = window.getSelection();
  const selectionInEditor = Boolean(
    selection &&
      (selection.anchorNode === editor ||
        editor.contains(selection.anchorNode) ||
        selection.focusNode === editor ||
        editor.contains(selection.focusNode))
  );
  return !fieldFocus && selectionInEditor;
}

/**
 * The format strip and its link dialog, shared by the single-block editor and
 * the list editor. `getEditor` is the one difference: a block has one editor,
 * a list has one per item and the focused item is the target.
 */
export function RichTextToolbar({
  getEditor,
  onCommit,
  actionsRef,
  className,
}: RichTextToolbarProps) {
  const getEditorRef = useRef(getEditor);
  getEditorRef.current = getEditor;
  const { format: selectionFormat, refresh: syncSelectionFormat } = useSelectionFormat({
    getEditor: () => getEditorRef.current(),
    signals: 'document',
    shouldSync: composerSelectionIsCurrent,
  });
  const { surfaceState, applyCommand, insertEmoji, onEmojiOpenChange, linkEntry } =
    useInlineFormatController({
      surface: 'composer',
      format: selectionFormat,
      getEditor: () => getEditorRef.current(),
      onCommit,
      refresh: syncSelectionFormat,
    });

  const actions = useMemo<RichTextActions>(() => ({ applyCommand }), [applyCommand]);

  useEffect(() => {
    if (!actionsRef) return;
    actionsRef.current = actions;
    return () => {
      if (actionsRef.current === actions) actionsRef.current = null;
    };
  }, [actions, actionsRef]);

  return (
    <>
      <Editor.InlineToolbar
        variant="pill"
        commands={surfaceState.commands}
        activeCommands={surfaceState.activeCommands}
        onCommand={applyCommand}
        onInsertEmoji={insertEmoji}
        onEmojiOpenChange={onEmojiOpenChange}
        className={
          className ??
          'flex flex-wrap items-center gap-0.5 border-b border-white/10 bg-slate-900/70 px-2 py-1.5'
        }
      />
      {linkEntry.isOpen ? (
        <Editor.LinkDialog
          controller={linkEntry}
          presentation="inline"
          title="Insert link"
          insertLabel="Insert link"
          updateLabel="Update link"
        />
      ) : null}
    </>
  );
}
