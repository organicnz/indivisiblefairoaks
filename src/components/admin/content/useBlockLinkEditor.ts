'use client';

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { EditorInlineRegionHandle } from '@/components/editor';
import {
  currentLinkHref,
  editableForNode,
  insertLinkAtSelection,
  linkInsertionRefusal,
  unlinkSelection,
} from '@/lib/rich-text-dom';

export interface BlockLinkEditor {
  blockId: string;
  href: string;
}

interface Options {
  blockRefs: RefObject<Map<string, HTMLElement>>;
  regions: RefObject<Map<string, EditorInlineRegionHandle>>;
  /**
   * Write the DOM the link operation produced back into the block model.
   *
   * A textual block stores one HTML string; a list stores one string per item.
   * The hook owns the selection and the link mechanics, not the block shape.
   */
  commitDom: (blockId: string, root: HTMLElement) => void;
}

/** The contentEditable a range starts in, falling back to the block root. */
function editableForRange(root: HTMLElement, range: Range): HTMLElement {
  const editable = editableForNode(range.startContainer);
  return editable && (editable === root || root.contains(editable)) ? editable : root;
}

interface CapturedLink {
  blockId: string;
  /** The block's registered root: one editable, or a list containing them. */
  root: HTMLElement;
  /** The actual editable the link operation targets. */
  element: HTMLElement;
  range: Range;
  restoreOnClose: boolean;
}

/**
 * The block editor's link-editor state and range lifecycle.
 *
 * The block's DOM is not React's: a popover takes focus and collapses the live
 * selection, so the range has to be captured before it opens and re-applied
 * after it closes. That selection lifecycle belongs to `Editor.InlineRegion`;
 * this hook owns only the link popover's state, URL and refusal.
 */
export function useBlockLinkEditor({ blockRefs, regions, commitDom }: Options) {
  const [linkEditor, setLinkEditor] = useState<BlockLinkEditor | null>(null);
  /**
   * The one snapshot this popover needs. `restoreOnClose` is set only by
   * cancel, so apply/remove keep the caret the DOM layer chose; the range
   * itself is captured and restored by the block's `Editor.InlineRegion`.
   */
  const captured = useRef<CapturedLink | null>(null);
  /**
   * A refusal is shown by the block's toolbar instead of being swallowed: the
   * link button exists on every block, so a no-op is indistinguishable from a
   * broken control.
   */
  const [refusal, setRefusal] = useState<{ blockId: string; message: string } | null>(null);

  const clearLinkRefusal = useCallback(() => setRefusal(null), []);

  const closeLinkEditor = useCallback(() => {
    if (linkEditor && captured.current && regions.current.get(linkEditor.blockId)) {
      captured.current = { ...captured.current, blockId: linkEditor.blockId, restoreOnClose: true };
    }
    clearLinkRefusal();
    setLinkEditor(null);
  }, [clearLinkRefusal, linkEditor, regions]);

  const openLinkEditor = useCallback(
    (blockId: string) => {
      const root = blockRefs.current.get(blockId);
      const region = regions.current.get(blockId);
      if (!root || !region) return;
      /*
       * A live caret in another contentEditable is an explicit choice there.
       * The region remembers this block's last range, so without this guard a
       * click on this block's toolbar would reopen the link editor on that
       * remembered item and silently edit the wrong block.
       */
      const focusedEditable = editableForNode(document.activeElement ?? document.body);
      if (focusedEditable && focusedEditable !== root && !root.contains(focusedEditable)) {
        setRefusal({ blockId, message: 'Place the cursor in this block to add a link.' });
        return;
      }
      /*
       * The region refuses a selection that lives in another block. The
       * toolbar renders one of these buttons per block, so without the guard a
       * click on block B while the caret is in block A would fall back to the
       * end of B and silently append a link there.
       */
      const range = region.captureRange();
      if (!range) {
        setRefusal({ blockId, message: 'Place the cursor in this block to add a link.' });
        return;
      }
      clearLinkRefusal();
      captured.current = {
        blockId,
        root,
        element: editableForRange(root, range),
        range,
        restoreOnClose: false,
      };
      setLinkEditor({ blockId, href: currentLinkHref(root, range) });
    },
    [blockRefs, clearLinkRefusal, regions]
  );

  const applyLink = useCallback(
    (blockId: string, href: string) => {
      const pending = captured.current;
      if (!pending || pending.blockId !== blockId) {
        return 'Place the cursor in this block to add a link.';
      }
      if (!pending.element.isConnected || !pending.root.isConnected) {
        return 'The block is no longer on the page.';
      }
      const refusal = linkInsertionRefusal(pending.element, pending.range);
      if (refusal) return refusal;
      if (!insertLinkAtSelection(pending.element, href, pending.range)) {
        return 'That selection cannot take a link.';
      }
      /*
       * The model is about to hold exactly what the DOM now holds, so keep the
       * bridge's last-written value in step rather than leaving it at the
       * pre-link HTML. For a list the writer reads every item, not the root.
       */
      commitDom(blockId, pending.root);
      captured.current = null;
      clearLinkRefusal();
      setLinkEditor(null);
      return null;
    },
    [clearLinkRefusal, commitDom]
  );

  const removeLink = useCallback(
    (blockId: string) => {
      const pending = captured.current;
      if (!pending || pending.blockId !== blockId || !pending.element.isConnected) {
        captured.current = null;
        clearLinkRefusal();
        setLinkEditor(null);
        return;
      }
      if (unlinkSelection(pending.element, pending.range)) {
        commitDom(blockId, pending.root);
      }
      captured.current = null;
      clearLinkRefusal();
      setLinkEditor(null);
    },
    [clearLinkRefusal, commitDom]
  );

  /*
   * Restore focus after the popover has unmounted. Doing it before the state
   * update would hand focus to the editor and then let the removed input's
   * unmount move it back to `<body>`, which is what a cancel used to do.
   */
  useEffect(() => {
    if (linkEditor) return;
    const pending = captured.current;
    if (!pending?.restoreOnClose) return;
    captured.current = null;
    const region = regions.current.get(pending.blockId);
    if (!region) return;
    if (region.restoreRange(pending.range)) return;
    region.focusEnd();
  }, [linkEditor, regions]);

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
