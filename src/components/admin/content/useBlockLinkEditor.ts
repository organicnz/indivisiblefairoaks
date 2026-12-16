'use client';

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import {
  type EditorInlineRegionHandle,
  type LinkEntryConfirmResult,
  useLinkEntryDialog,
} from '@/components/editor';
import {
  currentLinkHref,
  editableForNode,
  insertLinkAtSelection,
  linkInsertionRefusal,
  unlinkSelection,
} from '@/lib/rich-text-dom';

export interface BlockLinkContext {
  blockId: string;
  /** The block's registered root: one editable, or a list containing them. */
  root: HTMLElement;
  /** The actual editable the link operation targets. */
  element: HTMLElement;
  range: Range;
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

/**
 * The block editor's link-editor selection lifecycle.
 *
 * Draft values, validation, refusal display and the open/closed session live in
 * the shared `useLinkEntryDialog` controller and `Editor.LinkDialog` block
 * presentation. This hook owns only the block-specific half: capturing the
 * block's range before the toolbar takes focus, refusing a foreign caret,
 * restoring the range after cancel, and committing the DOM change back to the
 * block model.
 */
export function useBlockLinkEditor({ blockRefs, regions, commitDom }: Options) {
  /**
   * A refusal is shown by the block's toolbar instead of being swallowed: the
   * link button exists on every block, so a no-op is indistinguishable from a
   * broken control.
   */
  const [refusal, setRefusal] = useState<{ blockId: string; message: string } | null>(null);
  const pendingRestore = useRef<BlockLinkContext | null>(null);
  const skipRestore = useRef(false);
  const clearLinkRefusal = useCallback(() => setRefusal(null), []);

  const linkEntry = useLinkEntryDialog<BlockLinkContext>({
    onConfirm: ({ href }, context): LinkEntryConfirmResult => {
      if (!context.element.isConnected || !context.root.isConnected) {
        return { ok: false, reason: 'The block is no longer on the page.' };
      }
      const refusalReason = linkInsertionRefusal(context.element, context.range);
      if (refusalReason) return { ok: false, reason: refusalReason };
      if (!insertLinkAtSelection(context.element, href, context.range)) {
        return { ok: false, reason: 'That selection cannot take a link.' };
      }
      /*
       * The model is about to hold exactly what the DOM now holds, so keep the
       * bridge's last-written value in step rather than leaving it at the
       * pre-link HTML. For a list the writer reads every item, not the root.
       */
      commitDom(context.blockId, context.root);
      pendingRestore.current = null;
      clearLinkRefusal();
      return { ok: true };
    },
    onCancel: (context) => {
      clearLinkRefusal();
      if (skipRestore.current) {
        skipRestore.current = false;
        return;
      }
      /*
       * Restore after the dialog unmounts. Doing it before the state update
       * hands focus to the editor and then lets the removed input's unmount
       * move it back to `<body>`.
       */
      pendingRestore.current = context;
    },
  });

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
      linkEntry.open(
        { blockId, root, element: editableForRange(root, range), range },
        { href: currentLinkHref(root, range) }
      );
    },
    [blockRefs, clearLinkRefusal, linkEntry, regions]
  );

  const removeLink = useCallback(() => {
    const context = linkEntry.context;
    if (!context) return;
    skipRestore.current = true;
    if (context.element.isConnected && unlinkSelection(context.element, context.range)) {
      commitDom(context.blockId, context.root);
    }
    linkEntry.close();
  }, [commitDom, linkEntry]);

  useEffect(() => {
    if (linkEntry.isOpen) return;
    const pending = pendingRestore.current;
    if (!pending) return;
    pendingRestore.current = null;
    const region = regions.current.get(pending.blockId);
    if (!region) return;
    if (region.restoreRange(pending.range)) return;
    region.focusEnd();
  }, [linkEntry.isOpen, regions]);

  return {
    linkEntry,
    linkRefusal: refusal,
    openLinkEditor,
    removeLink,
    clearLinkRefusal,
  };
}
