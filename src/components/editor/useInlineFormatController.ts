'use client';

import { useCallback, useMemo, useRef } from 'react';
import {
  currentLinkHref,
  focusRange,
  insertLinkAtSelection,
  insertTextAtSelection,
  linkInsertionRefusal,
  rangeAtEnd,
  selectionRangeInEditor,
} from '@/lib/rich-text-dom';
import type { SelectionFormat } from '@/lib/rich-text-format';
import { type LinkEntryController, useLinkEntryDialog } from './EditorLinkDialog';
import {
  applyInlineFormatCommand,
  type InlineFormatCommand,
  type InlineSurface,
  inlineLinkCommandOwner,
  inlineSurfaceState,
} from './inline-commands';

/** Inline surfaces whose link command opens the shared dialog over a captured range. */
export type InlineDialogSurface = Extract<InlineSurface, 'composer' | 'table'>;

export interface InlineLinkTarget {
  editor: HTMLElement;
  range: Range;
}

export interface InlineUnavailablePolicy {
  /** Shown when a link confirmation arrives after the editor disconnected. */
  reason: string;
  /** Keep the link dialog open showing the reason, or close it. */
  keepOpen: boolean;
}

export interface UseInlineFormatControllerOptions {
  surface: InlineDialogSurface;
  /** Selection format derived by the surface's single `useSelectionFormat` call. */
  format: SelectionFormat;
  getEditor: () => HTMLElement | null;
  /**
   * Write the edited DOM back into the owning surface. The controller passes
   * `intent: null` for toolbar, link and emoji actions so each is one undo step.
   */
  onCommit: (editor: HTMLElement, intent?: string | null) => void;
  /** Refresh the selection format after a controller-driven edit or dialog close. */
  refresh: (editor?: HTMLElement | null) => void;
  /** Behavior when a link confirmation arrives after the editor disconnected. */
  unavailable?: InlineUnavailablePolicy;
}

export interface InlineFormatController {
  surfaceState: ReturnType<typeof inlineSurfaceState>;
  applyCommand: (command: InlineFormatCommand) => void;
  insertEmoji: (emoji: string) => boolean;
  onEmojiOpenChange: (open: boolean) => void;
  linkEntry: LinkEntryController<InlineLinkTarget>;
}

/**
 * One command, link and emoji controller for the composer rich-text toolbar
 * and table cells.
 *
 * Those two surfaces used to duplicate the same registry lookup, link-dialog
 * lifecycle, link insertion checks and captured emoji target. This hook owns
 * those actions while each surface keeps its own selection-format subscription
 * and consumes the shared `useContentEditableBinding` for DOM behavior.
 */
export function useInlineFormatController({
  surface,
  format,
  getEditor,
  onCommit,
  refresh,
  unavailable = { reason: 'The editor is no longer on the page.', keepOpen: true },
}: UseInlineFormatControllerOptions): InlineFormatController {
  const getEditorRef = useRef(getEditor);
  getEditorRef.current = getEditor;
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  const linkEntry = useLinkEntryDialog<InlineLinkTarget>({
    onConfirm: (target, context) => {
      if (!context.editor.isConnected) {
        return { ok: false, reason: unavailable.reason, keepOpen: unavailable.keepOpen };
      }
      const refusal = linkInsertionRefusal(context.editor, context.range);
      if (refusal) return { ok: false, reason: refusal };
      insertLinkAtSelection(context.editor, target.href, context.range);
      onCommitRef.current(context.editor, null);
      refreshRef.current(context.editor);
      return { ok: true };
    },
    onCancel: (context) => {
      if (!context.editor.isConnected) return;
      focusRange(context.editor, context.range);
      refreshRef.current(context.editor);
    },
  });
  const openLinkEntry = linkEntry.open;

  const openLink = useCallback(
    (editor: HTMLElement) => {
      const range = (selectionRangeInEditor(editor) ?? rangeAtEnd(editor)).cloneRange();
      openLinkEntry({ editor, range }, { href: currentLinkHref(editor, range) });
    },
    [openLinkEntry]
  );

  const applyCommand = useCallback(
    (command: InlineFormatCommand) => {
      const editor = getEditorRef.current();
      if (!editor) return;
      if (inlineLinkCommandOwner(surface, command) === 'dialog') {
        openLink(editor);
        return;
      }
      if (!applyInlineFormatCommand(command, editor)) return;
      onCommitRef.current(editor, null);
      refreshRef.current(editor);
    },
    [openLink, surface]
  );

  /*
   * The picker's search field takes focus after it opens. Capture the target
   * editor while the author's selection still points at it, or a list toolbar
   * would fall back to the first item when the emoji is chosen.
   */
  const emojiEditorRef = useRef<HTMLElement | null>(null);
  const onEmojiOpenChange = useCallback((open: boolean) => {
    emojiEditorRef.current = open ? getEditorRef.current() : null;
  }, []);

  const insertEmoji = useCallback((emoji: string): boolean => {
    const captured = emojiEditorRef.current;
    const editor = captured?.isConnected ? captured : getEditorRef.current();
    emojiEditorRef.current = null;
    if (!editor) return false;
    if (!insertTextAtSelection(editor, emoji)) return false;
    onCommitRef.current(editor, null);
    refreshRef.current(editor);
    return true;
  }, []);

  const surfaceState = useMemo(() => inlineSurfaceState(surface, format), [format, surface]);

  return { surfaceState, applyCommand, insertEmoji, onEmojiOpenChange, linkEntry };
}
