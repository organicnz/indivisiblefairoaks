'use client';

import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { Block } from '@/lib/blocks';

/** Debounce is short enough to feel live and long enough not to thrash re-renders. */
const BLOCK_INPUT_DEBOUNCE_MS = 120;

/**
 * The one change callback every block surface emits through.
 *
 * `intent` is how the change should be grouped for undo: a string coalesces
 * consecutive edits of the same run, `null` makes it a step of its own.
 *
 * Only the editor knows which is which. A model update looks identical whether
 * it came from a keystroke or from the author deleting a block, and the parent
 * cannot guess — so an omitted intent is a discrete change, which is the safe
 * default: it can only mean "undo steps too fine", never "undo swallowed a
 * block you deleted".
 */
export type BlockChangeHandler = (blocks: Block[], intent?: string | null) => void;

export interface BlockDraftBridge {
  /** The model with every unflushed keystroke folded in. The only array to build from. */
  liveBlocks: () => Block[];
  /**
   * Run a structural operation against the live document.
   *
   * The pending keystrokes are folded into the base *without* a second
   * `onChange`. They are not separate history entries because they are not a
   * separate render: React batches the whole event, so from the model's point
   * of view this is one atomic transition.
   */
  structural: (build: (current: Block[]) => Block[], intent?: string | null) => Block[];
  /**
   * Record one keystroke and schedule the shared flush. `intent` overrides the
   * typing burst key; `null` marks a programmatic mutation (emoji, format,
   * link) as its own undo step.
   */
  scheduleUpdate: (block: Block, html: string, intent?: string | null) => void;
  /**
   * Commit pending keystrokes now. Opening the emoji picker calls this so the
   * typing burst before the picker becomes its own history step instead of
   * being merged with the emoji insertion.
   */
  flushPending: () => void;
  /**
   * Drop pending keystrokes and their timer without calling `onChange`.
   * Returns true when there was something to drop. History actions use this
   * to cancel an uncommitted typing burst before an undo or a snapshot swap.
   */
  cancelPending: () => boolean;
  /** Whether a block's DOM input is still waiting for the debounce to commit. */
  hasPendingInput: (blockId: string) => boolean;
}

/**
 * Fold a set of pending keystrokes into a block array. Pure, and module-level so
 * the debounce, the structural operations and the tests all agree on it.
 */
function applyPendingHtml(base: Block[], updates: Map<string, string>): Block[] {
  if (updates.size === 0) return base;
  let next = base;
  for (const [id, html] of updates) {
    next = next.map((b) => (b.id === id ? ({ ...b, html } as Block) : b));
  }
  return next;
}

/**
 * The undo intent for one burst of keystrokes.
 *
 * Field-scoped, so typing in two blocks never merges into one undo step. Sorted
 * so the key describes the *set* of blocks rather than the order they were
 * clicked in, and — deliberately — so that a single block yields exactly
 * `type:<id>`, byte-identical to the key used before this became a map. That
 * keeps a continuous run of typing in one block coalescing into one undo step.
 */
function burstIntent(ids: Iterable<string>): string {
  return `type:${[...ids].sort().join(',')}`;
}

/**
 * The DOM-to-model half of the block editor, shared by every authoring surface.
 *
 * A keystroke reaches the DOM instantly and the model on a debounce, so between
 * the two there are two candidate documents: `committed` is what the model
 * holds, `pendingHtml` is every keystroke not yet folded into it.
 *
 * **Every structural operation reads `liveBlocks()`, never the `blocks`
 * prop.** That single rule is what makes type-then-Enter safe, and it is not
 * an optimisation. The previous code shared one `setTimeout` across all
 * blocks and closed over the `blocks` array captured when the keystroke was
 * rendered, which failed three ways at once:
 *
 *   - typing in block A then block B inside one window *cancelled* A's
 *     flush, so A's last characters never reached the model;
 *   - pressing Enter inside the window fired an insert, and the pending flush
 *     then wrote the pre-Enter array back through `onChange` — silently
 *     deleting the paragraph the caret had just been moved into;
 *   - converting, duplicating or splitting a block read the stale `html` and
 *     carried across text the author could see but the model had not.
 *
 * Type-then-Enter is the single most common action in a block editor, so this
 * was the most common way to lose a sentence.
 */
export function useBlockDraftBridge(
  blocks: Block[],
  onChange: BlockChangeHandler
): BlockDraftBridge {
  const committed = useRef<Block[]>(blocks);
  const pendingHtml = useRef(new Map<string, string>());
  const pendingDiscrete = useRef(false);
  const inputTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useLayoutEffect(() => {
    committed.current = blocks;
  }, [blocks]);

  const liveBlocks = useCallback((): Block[] => {
    if (pendingHtml.current.size === 0) return committed.current;
    return applyPendingHtml(committed.current, pendingHtml.current);
  }, []);

  const takePending = useCallback((): { updates: Map<string, string>; discrete: boolean } => {
    if (inputTimer.current) {
      clearTimeout(inputTimer.current);
      inputTimer.current = null;
    }
    const updates = new Map(pendingHtml.current);
    pendingHtml.current = new Map();
    const discrete = pendingDiscrete.current;
    pendingDiscrete.current = false;
    return { updates, discrete };
  }, []);

  const structural = useCallback(
    (build: (current: Block[]) => Block[], intent: string | null = null): Block[] => {
      const { updates } = takePending();
      const base = applyPendingHtml(committed.current, updates);
      const next = build(base);
      /*
       * The pending keystrokes ride along in `next`, so the second argument is
       * the one intent for the whole transition. Emitting them as their own
       * `onChange` would give the parent two calls whose last writer relabels
       * the other's undo entry.
       */
      onChange(next, intent);
      return next;
    },
    [onChange, takePending]
  );

  /**
   * The writer half of the debounce, and the counterpart to `liveBlocks()`.
   *
   * A keystroke is recorded into `pendingHtml` and flushed up to
   * `BLOCK_INPUT_DEBOUNCE_MS` later. One shared timer is deliberate: the flush
   * commits *every* pending block in a single `onChange`, so a burst that spans
   * two blocks is one atomic model transition and one undo step. The old code
   * shared a timer but flushed only the last block, so the second block's
   * keystroke cancelled the first block's flush and silently dropped it.
   */
  const flushPending = useCallback(() => {
    const { updates, discrete } = takePending();
    if (updates.size === 0) return;
    // Every block named in the intent, so two bursts touching different
    // blocks are never collapsed into a single undo entry while a run of
    // typing in one block stays one entry. A programmatic mutation is its own
    // step even if typing is in the same pending batch.
    onChange(
      applyPendingHtml(committed.current, updates),
      discrete ? null : burstIntent(updates.keys())
    );
  }, [onChange, takePending]);

  const cancelPending = useCallback((): boolean => {
    const hadPending = pendingHtml.current.size > 0 || pendingDiscrete.current;
    takePending();
    return hadPending;
  }, [takePending]);

  const hasPendingInput = useCallback(
    (blockId: string): boolean => pendingHtml.current.has(blockId),
    []
  );

  const scheduleUpdate = useCallback(
    (block: Block, html: string, intent?: string | null) => {
      pendingHtml.current.set(block.id, html);
      if (intent === null) pendingDiscrete.current = true;
      if (inputTimer.current) clearTimeout(inputTimer.current);
      inputTimer.current = setTimeout(flushPending, BLOCK_INPUT_DEBOUNCE_MS);
    },
    [flushPending]
  );

  // A pending flush must never survive the editor. Committing it during unmount
  // would call `onChange` on a parent that has already dropped the document, and
  // could resurrect a block the author had deleted on the way out.
  useEffect(
    () => () => {
      if (inputTimer.current) clearTimeout(inputTimer.current);
    },
    []
  );

  return { liveBlocks, structural, scheduleUpdate, flushPending, cancelPending, hasPendingInput };
}
