'use client';

import { type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import type { EditorInlineRegionHandle } from '@/components/editor';
import type { Block } from '@/lib/blocks';
import {
  currentLinkHref,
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
  domHtml: RefObject<Map<string, string>>;
  regions: RefObject<Map<string, EditorInlineRegionHandle>>;
  update: (id: string, patch: Partial<Block>, intent?: string | null) => void;
}

/**
 * The block editor's link-editor state and range lifecycle.
 *
 * The block's DOM is not React's: a popover takes focus and collapses the live
 * selection, so the range has to be captured before it opens and re-applied
 * after it closes. That selection lifecycle belongs to `Editor.InlineRegion`;
 * this hook owns only the link popover's state, URL and refusal.
 */
export function useBlockLinkEditor({ blockRefs, domHtml, regions, update }: Options) {
  const [linkEditor, setLinkEditor] = useState<BlockLinkEditor | null>(null);
  /**
   * The one snapshot this popover needs. `restoreOnClose` is set only by
   * cancel, so apply/remove keep the caret the DOM layer chose; the range
   * itself is captured and restored by the block's `Editor.InlineRegion`.
   */
  const captured = useRef<{ blockId: string; range: Range; restoreOnClose: boolean } | null>(null);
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
    if (linkEditor && captured.current && regions.current.get(linkEditor.blockId)) {
      captured.current = { ...captured.current, blockId: linkEditor.blockId, restoreOnClose: true };
    }
    clearLinkRefusal();
    setLinkEditor(null);
  }, [clearLinkRefusal, linkEditor, regions]);

  const openLinkEditor = useCallback(
    (blockId: string) => {
      const editor = blockRefs.current.get(blockId);
      const region = regions.current.get(blockId);
      if (!editor || !region) return;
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
      captured.current = { blockId, range, restoreOnClose: false };
      setLinkEditor({ blockId, href: currentLinkHref(editor, range) });
    },
    [blockRefs, clearLinkRefusal, regions]
  );

  const applyLink = useCallback(
    (blockId: string, href: string) => {
      const editor = blockRefs.current.get(blockId);
      if (!editor) return null;
      const range = captured.current?.range ?? null;
      const refusal = linkInsertionRefusal(editor, range);
      if (refusal) return refusal;
      if (!insertLinkAtSelection(editor, href, range)) {
        return 'That selection cannot take a link.';
      }
      // The model is about to hold exactly what the DOM now holds, so keep the
      // bridge's last-written value in step rather than leaving it at the
      // pre-link HTML.
      commitEditor(blockId, editor);
      captured.current = null;
      clearLinkRefusal();
      setLinkEditor(null);
      return null;
    },
    [blockRefs, clearLinkRefusal, commitEditor]
  );

  const removeLink = useCallback(
    (blockId: string) => {
      const editor = blockRefs.current.get(blockId);
      if (editor && unlinkSelection(editor, captured.current?.range ?? null)) {
        commitEditor(blockId, editor);
      }
      captured.current = null;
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
