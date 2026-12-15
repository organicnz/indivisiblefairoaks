'use client';

import { useCallback, useLayoutEffect, useRef } from 'react';
import type { EditorInlineRegionHandle } from '@/components/editor';
import { type Block, isListBlock, isTextualBlock } from '@/lib/blocks';
import { placeCaretAtEnd } from '@/lib/rich-text-dom';
import { focusListItemAt, listItemsIn } from './list-dom';

/** The list item a structural change should put the caret in, once rendered. */
export interface PendingListItem {
  blockId: string;
  index: number;
  atEnd: boolean;
}

export interface BlockDomSync {
  /** Each block's contenteditable root element. */
  blockRefs: React.RefObject<Map<string, HTMLElement>>;
  /** The inline region mounted for each block, used by the link popover. */
  regions: React.RefObject<Map<string, EditorInlineRegionHandle>>;
  /** Last HTML written into each block DOM, so a no-op input emits nothing. */
  domHtml: React.RefObject<Map<string, string>>;
  registerBlock: (id: string) => (el: HTMLElement | null) => void;
  registerRegion: (id: string) => (region: EditorInlineRegionHandle | null) => void;
  /** A block to focus after a structural change has rendered. */
  pendingFocus: React.RefObject<string | null>;
  /** A list item to focus after a structural change has rendered. */
  pendingListItem: React.RefObject<PendingListItem | null>;
  /** Rewrite the registered DOM from the committed model (cancel pending input). */
  resyncDom: (blocks: Block[]) => void;
}

/**
 * The DOM half of the block editor: element registration, model-to-DOM writes,
 * and the caret restoration a structural change asks for.
 *
 * React renders the block list once and from then on the DOM is the source of
 * truth while typing; React only intervenes for structural changes (reorder,
 * convert, delete). Re-rendering a contenteditable from React mid-keystroke is
 * what makes naive editors drop the caret, so the inner HTML is never bound
 * through JSX. Keeping that rule in one hook means every structural operation
 * reaches the DOM the same way.
 */
export function useBlockDomSync(
  blocks: Block[],
  hasPendingInput?: (blockId: string) => boolean
): BlockDomSync {
  const blockRefs = useRef(new Map<string, HTMLElement>());
  const regions = useRef(new Map<string, EditorInlineRegionHandle>());
  const domHtml = useRef(new Map<string, string>());
  const pendingFocus = useRef<string | null>(null);
  const pendingListItem = useRef<PendingListItem | null>(null);

  const registerBlock = useCallback(
    (id: string) => (el: HTMLElement | null) => {
      if (el) blockRefs.current.set(id, el);
      else blockRefs.current.delete(id);
    },
    []
  );

  const registerRegion = useCallback(
    (id: string) => (region: EditorInlineRegionHandle | null) => {
      if (region) regions.current.set(id, region);
      else regions.current.delete(id);
    },
    []
  );

  /**
   * The list is one block with several contentEditables, so unlike a textual
   * block it has no single `html` value to write. React renders the `<li>`
   * shells; this fills their contents on first mount, after an item is added or
   * removed, and after undo/revision restore. The equality check is the caret
   * guard: while typing, the DOM already holds the next item.
   */
  const writeListDom = useCallback((block: Block) => {
    if (block.type !== 'bulletList' && block.type !== 'orderedList') return;
    const root = blockRefs.current.get(block.id);
    if (!root) return;
    const items = listItemsIn(root);
    for (const [index, html] of block.items.entries()) {
      const item = items[index];
      if (item && item.innerHTML !== html) item.innerHTML = html;
    }
  }, []);

  /** Push model HTML into the DOM for one block, leaving the caret alone when possible. */
  const writeBlockDom = useCallback(
    (block: Block) => {
      const el = blockRefs.current.get(block.id);
      if (!el) return;
      const next = isTextualBlock(block) ? block.html : '';
      if (el.innerHTML === next) return;
      /*
       * A shortcut flushes the previous step, mutates the DOM, and queues its own
       * input in the same keydown. React then renders the flushed model before
       * the shortcut's input commits. Writing that older HTML would erase the new
       * mark and collapse the selection, so pending DOM input stays authoritative
       * until its own commit lands.
       */
      if (hasPendingInput?.(block.id)) return;
      // The early return above is what protects the caret: while typing, the DOM
      // already holds the new value, so a model round trip is a no-op. innerHTML is
      // only ever replaced when the value genuinely differs, which happens on a
      // structural change (convert, duplicate) and never mid-keystroke.
      el.innerHTML = next;
      domHtml.current.set(block.id, next);
    },
    [hasPendingInput]
  );

  /** Rewrite the mounted editables from a committed block array. */
  const resyncDom = useCallback(
    (current: Block[]) => {
      for (const block of current) {
        if (isTextualBlock(block)) writeBlockDom(block);
        else if (isListBlock(block)) writeListDom(block);
      }
    },
    [writeBlockDom, writeListDom]
  );

  // Sync the DOM whenever the model changes structurally.
  useLayoutEffect(() => {
    resyncDom(blocks);
    const live = new Set(blocks.map((b) => b.id));
    for (const id of domHtml.current.keys()) {
      if (!live.has(id)) domHtml.current.delete(id);
    }
  }, [blocks, domHtml, resyncDom]);

  useLayoutEffect(() => {
    const wantedItem = pendingListItem.current;
    if (wantedItem) {
      pendingListItem.current = null;
      if (!blocks.some((block) => block.id === wantedItem.blockId)) return;
      const root = blockRefs.current.get(wantedItem.blockId);
      if (root) focusListItemAt(root, wantedItem.index, wantedItem.atEnd);
      return;
    }

    const wanted = pendingFocus.current;
    if (!wanted) return;
    // Only focus a block that survived the update. A block removed in the same
    // tick (Enter on a list's last empty item, say) must not steal the caret.
    if (!blocks.some((b) => b.id === wanted)) return;
    pendingFocus.current = null;
    const el = blockRefs.current.get(wanted);
    if (!el) return;
    el.focus();
    placeCaretAtEnd(el);
  }, [blocks]);

  return {
    blockRefs,
    regions,
    domHtml,
    registerBlock,
    registerRegion,
    pendingFocus,
    pendingListItem,
    resyncDom,
  };
}
