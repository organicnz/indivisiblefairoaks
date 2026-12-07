'use client';

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { Block } from '@/lib/blocks';
import {
  currentLinkHref,
  focusRange,
  insertLinkAtSelection,
  linkInsertionRefusal,
  placeCaretAtEnd,
  selectionRangeInEditor,
  unlinkSelection,
} from '@/lib/rich-text-dom';

export interface BlockLinkEditor {
  blockId: string;
  href: string;
}

interface Options {
  blockRefs: RefObject<Map<string, HTMLElement>>;
  domHtml: RefObject<Map<string, string>>;
  update: (id: string, patch: Partial<Block>, intent?: string | null) => void;
}

/**
 * The block editor's link-editor state and range lifecycle.
 *
 * The block's DOM is not React's: a popover takes focus and collapses the live
 * selection, so the range has to be captured before it opens and re-applied
 * after it closes. Keeping that in one hook means the editor component is not
 * also the owner of a second, subtly different link state machine.
 */
export function useBlockLinkEditor({ blockRefs, domHtml, update }: Options) {
  const [linkEditor, setLinkEditor] = useState<BlockLinkEditor | null>(null);
  const savedRange = useRef<Range | null>(null);
  /** Set only by cancel, so apply/remove keep the caret the DOM layer chose. */
  const pendingFocus = useRef<{ blockId: string; range: Range | null } | null>(null);
  /**
   * A refusal is shown by the block's toolbar instead of being swallowed: the
   * link button exists on every block, so a no-op is indistinguishable from a
   * broken control.
   */
  const [refusal, setRefusal] = useState<{ blockId: string; message: string } | null>(null);

  const commitEditor = useCallback(
    (blockId: string, editor: HTMLElement) => {
      domHtml.current.set(blockId, editor.innerHTML);
      update(blockId, { html: editor.innerHTML } as Partial<Block>, null);
    },
    [domHtml, update]
  );
  const clearLinkRefusal = useCallback(() => setRefusal(null), []);

  const closeLinkEditor = useCallback(() => {
    if (linkEditor) {
      const editor = blockRefs.current.get(linkEditor.blockId);
      if (editor) {
        pendingFocus.current = { blockId: linkEditor.blockId, range: savedRange.current };
      }
    }
    clearLinkRefusal();
    setLinkEditor(null);
  }, [blockRefs, clearLinkRefusal, linkEditor]);

  const openLinkEditor = useCallback(
    (blockId: string) => {
      const editor = blockRefs.current.get(blockId);
      if (!editor) return;
      /*
       * `selectionRangeInEditor` refuses a selection that lives in another
       * block. The toolbar renders one of these buttons per block, so without
       * the guard a click on block B while the caret is in block A would fall
       * back to the end of B and silently append a link there.
       */
      const range = selectionRangeInEditor(editor);
      if (!range) {
        setRefusal({ blockId, message: 'Place the cursor in this block to add a link.' });
        return;
      }
      clearLinkRefusal();
      savedRange.current = range.cloneRange();
      setLinkEditor({ blockId, href: currentLinkHref(editor, range) });
    },
    [blockRefs, clearLinkRefusal]
  );

  const applyLink = useCallback(
    (blockId: string, href: string) => {
      const editor = blockRefs.current.get(blockId);
      if (!editor) return null;
      const refusal = linkInsertionRefusal(editor, savedRange.current);
      if (refusal) return refusal;
      if (!insertLinkAtSelection(editor, href, savedRange.current)) {
        return 'That selection cannot take a link.';
      }
      // The model is about to hold exactly what the DOM now holds, so keep the
      // bridge's last-written value in step rather than leaving it at the
      // pre-link HTML.
      commitEditor(blockId, editor);
      clearLinkRefusal();
      setLinkEditor(null);
      return null;
    },
    [blockRefs, clearLinkRefusal, commitEditor]
  );

  const removeLink = useCallback(
    (blockId: string) => {
      const editor = blockRefs.current.get(blockId);
      if (editor && unlinkSelection(editor, savedRange.current)) {
        commitEditor(blockId, editor);
      }
      clearLinkRefusal();
      setLinkEditor(null);
    },
    [blockRefs, clearLinkRefusal, commitEditor]
  );

  /*
   * Restore focus after the popover has unmounted. Doing it before the state
   * update would hand focus to the editor and then let the removed input's
   * unmount move it back to `<body>`, which is what a cancel used to do.
   */
  useEffect(() => {
    if (linkEditor) return;
    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    const editor = blockRefs.current.get(pending.blockId);
    if (!editor) return;
    if (pending.range && editor.contains(pending.range.commonAncestorContainer)) {
      focusRange(editor, pending.range);
    } else {
      placeCaretAtEnd(editor);
    }
  }, [blockRefs, linkEditor]);

  return {
    linkEditor,
    linkRefusal: refusal,
    openLinkEditor,
    closeLinkEditor,
    applyLink,
    removeLink,
    clearLinkRefusal,
  };
}
