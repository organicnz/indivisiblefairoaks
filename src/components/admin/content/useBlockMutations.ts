'use client';

import { useCallback } from 'react';
import {
  type Block,
  type CalloutTone,
  cloneBlockWithFreshIds,
  createContentBlock,
  isTextualBlock,
  nextBlockId,
} from '@/lib/blocks';
import type { BlockKind } from './block-definitions';
import type { PendingListItem } from './useBlockDomSync';

export interface BlockMutationsOptions {
  /** Run a structural change against the live document, with an undo intent. */
  structural: (build: (current: Block[]) => Block[], intent?: string | null) => Block[];
  /** The model with unflushed keystrokes folded in. */
  liveBlocks: () => Block[];
  pendingFocus: React.RefObject<string | null>;
  pendingListItem: React.RefObject<PendingListItem | null>;
}

export interface BlockMutations {
  makeBlock: (kind: BlockKind, tone?: CalloutTone) => Block;
  insertAt: (index: number, block: Block) => Block;
  removeAt: (index: number) => void;
  moveTo: (from: number, to: number) => void;
  move: (index: number, delta: number) => void;
  duplicateAt: (index: number) => void;
  convert: (index: number, kind: BlockKind, tone?: CalloutTone) => void;
}

/**
 * Every way a block's place in the document changes.
 *
 * All of them build from the live document and go through `structural`, so a
 * split, a convert or a duplicate made inside the input debounce window carries
 * the words on screen rather than the words last saved. Each operation sets the
 * focus it expects the next render to restore; the DOM hook performs it.
 *
 * A row is a layout container, not a leaf: `convert` refuses one, because
 * replacing it here would delete its columns. Every control that reaches this
 * function is hidden for a row, and the guard keeps a future one from making
 * the destructive path reachable again.
 */
export function useBlockMutations({
  structural,
  liveBlocks,
  pendingFocus,
  pendingListItem,
}: BlockMutationsOptions): BlockMutations {
  // One shared factory owns every block's fields and starter copy. The inline
  // surface asks for blank seeds because the caret lands in the new block; the
  // visual composer asks for sample seeds. Neither keeps a type switch.
  const makeBlock = useCallback(
    (kind: BlockKind, tone: CalloutTone = 'info'): Block =>
      createContentBlock(kind, { seed: 'blank', tone }),
    []
  );

  const insertAt = useCallback(
    (index: number, block: Block) => {
      structural((current) => {
        const next = [...current];
        next.splice(index, 0, block);
        return next;
      });
      return block;
    },
    [structural]
  );

  const removeAt = useCallback(
    (index: number) => {
      const removed = structural((current) => {
        const next = current.filter((_, i) => i !== index);
        // Never leave the document with zero blocks — the author would have
        // nowhere to click and typing would do nothing.
        return next.length ? next : [{ id: nextBlockId(), type: 'paragraph', html: '' } as Block];
      });
      const fallback = removed[Math.min(index, removed.length - 1)];
      if (fallback) pendingFocus.current = fallback.id;
    },
    [structural, pendingFocus]
  );

  /** Move a block to an absolute position. Shared by the drag and the buttons. */
  const moveTo = useCallback(
    (from: number, to: number) => {
      const latest = liveBlocks();
      if (to < 0 || to >= latest.length || from === to) return;
      structural((current) => {
        const next = [...current];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        return next;
      });
    },
    [structural, liveBlocks]
  );

  const move = useCallback(
    (index: number, delta: number) => {
      const latest = liveBlocks();
      const target = index + delta;
      if (target < 0 || target >= latest.length) return;
      moveTo(index, target);
    },
    [liveBlocks, moveTo]
  );

  const duplicateAt = useCallback(
    (index: number) => {
      const source = liveBlocks()[index];
      if (!source) return;

      // Fired from `liveBlocks()`, so the copy carries the words just typed
      // rather than the ones last saved. A row needs ids all the way down:
      // shallow-copying it gives the duplicate's columns and nested blocks the
      // original's addresses, which is the aliasing `cloneBlockWithFreshIds`
      // exists to prevent.
      const copy = cloneBlockWithFreshIds(source);
      structural((current) => {
        const next = [...current];
        next.splice(index + 1, 0, copy);
        return next;
      });
    },
    [structural, liveBlocks]
  );

  const convert = useCallback(
    (index: number, kind: BlockKind, tone: CalloutTone = 'info') => {
      const current = liveBlocks()[index];
      if (!current) return;
      if (current.type === 'row') return;
      const replacement = makeBlock(kind, tone);
      // Carry the author's words across the conversion — losing them because
      // they pressed the wrong arrow key is the fastest way to lose trust.
      // Sourced from `liveBlocks()`: converting inside the debounce window used
      // to carry the last *saved* words and silently revert what was on screen.
      if (isTextualBlock(current) && isTextualBlock(replacement)) {
        (replacement as { html: string }).html = current.html;
      } else if (
        isTextualBlock(current) &&
        (replacement.type === 'bulletList' || replacement.type === 'orderedList')
      ) {
        // A list's words live in its items, so converting a paragraph has to
        // carry the same HTML into the first item instead of dropping it.
        (replacement as { items: string[] }).items = [current.html];
      }
      structural((current_) => {
        const next = [...current_];
        next[index] = replacement;
        return next;
      });
      if (replacement.type === 'bulletList' || replacement.type === 'orderedList') {
        pendingFocus.current = null;
        pendingListItem.current = { blockId: replacement.id, index: 0, atEnd: true };
      } else {
        pendingFocus.current = replacement.id;
      }
    },
    [structural, liveBlocks, makeBlock, pendingFocus, pendingListItem]
  );

  return { makeBlock, insertAt, removeAt, moveTo, move, duplicateAt, convert };
}
