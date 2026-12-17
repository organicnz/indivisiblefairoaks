import type { Block } from '@/lib/blocks';
import type { VisualComposerMode } from '@/types/unified';
import type { ComposerDraftPreview } from './useComposerPagePreview';

/**
 * What a save handler reports back.
 *
 * `false` is the one meaningful refusal: the page declined the write. `true`
 * and `undefined` both mean it happened, because most handlers are `void` and
 * an async refactor should not silently stop closing the panel.
 */
export type VisualComposerSaveResult = boolean | undefined;

/** One block named as a batch styling target. */
export interface ComposerInspectorBlockTarget {
  index: number;
  id?: string;
  label: string;
  type: string;
}

export interface VisualComposerInspectorProps {
  open: boolean;
  onClose: () => void;
  block: Block | null;
  blockIndex: number | null;
  /** Local recovery scope, e.g. `composer:<page scope>:<block id>`. */
  recoveryScope?: string;
  /**
   * Returns `false` when the page refused the write — a duplicate anchor id,
   * for instance. The inspector then stays open with every edit intact rather
   * than closing over a save that did not happen.
   */
  onSaveBlock: (
    updatedBlock: Block,
    customClasses?: string,
    anchorId?: string,
    customStyle?: string
  ) => VisualComposerSaveResult;
  /**
   * Batch save: applies one set of design controls to every selected block.
   * `blockIndexes` are the targets; `updatedBlock` is the primary (draft) block.
   * Only used when `selectedBlockIndexes.length > 1`.
   */
  onSaveBlocks?: (
    updatedBlock: Block,
    blockIndexes: number[],
    customClasses?: string,
    anchorId?: string,
    customStyle?: string
  ) => VisualComposerSaveResult;
  /** Indexes of every block currently selected for batch styling. */
  selectedBlockIndexes?: number[];
  /**
   * The blocks a batch will style, named the way the page names them.
   * A count is not a scope: an operator about to write to several blocks at
   * once can check these before the click rather than after the toast.
   */
  selectedBlockTargets?: readonly ComposerInspectorBlockTarget[];
  /**
   * How many blocks the batch was opened for. When a block is deleted behind
   * the open panel the live target count drops, and this is the only way to
   * tell a shorter batch from a smaller selection.
   */
  expectedSelectedCount?: number;
  /** Anchor ids other blocks on this page already own. */
  takenAnchorIds?: readonly string[];
  /** Scroll this block into view on the page, without changing the selection. */
  onLocateBlock?: (blockIndex: number) => void;
  /**
   * Move the panel to the previous or next block without closing it.
   *
   * Working down a page used to mean close → find the next block → reopen, with
   * the discard prompt in the middle of the move. Navigation goes through the
   * same guard as closing, so an unapplied draft is still a decision.
   */
  onNavigateBlock?: (direction: 'previous' | 'next') => void;
  /** Whether there is a block before this one in the page. */
  canNavigatePrevious?: boolean;
  /** Whether there is a block after this one in the page. */
  canNavigateNext?: boolean;
  initialMode?: VisualComposerMode;
  /** Initial value of the "keep open after apply" toggle. */
  keepOpenOnApplyInitial?: boolean;
  /**
   * Ask the panel to close through its own unsaved-work guard.
   *
   * The page owns the document and can learn that the blocks underneath the
   * panel are about to be replaced; it cannot see the draft. So it asks with a
   * monotonically increasing token instead of closing directly, and the same
   * guard that Close, Escape and ⌘E use decides what happens: a clean panel
   * closes, a dirty one asks first.
   */
  closeRequest?: number;
  /**
   * Called when the operator answers a page-initiated close request with
   * "Back to editing".
   *
   * The overlay stages a region switch behind this prompt. Without a signal,
   * dismissing the prompt would leave the page believing a switch is still
   * pending even though the operator chose to keep the current document.
   */
  onCloseRequestCanceled?: () => void;
  /**
   * Report the unapplied design so the page itself can show it.
   *
   * Called with `null` whenever there is nothing to preview — the draft is
   * clean, the panel closed, or the component unmounted — so the page always
   * has a way back to its own markup. The overlay owns what "preview" means;
   * this panel only says what the draft looks like.
   */
  onPreviewChange?: (draft: ComposerDraftPreview | null) => void;
  /** Reorder this block up or down on the page directly from the composer. */
  onMoveBlock?: (direction: 'up' | 'down') => void;
  /** Delete this block from the document, through the same atomic deletion flow as the page. */
  onDeleteBlock?: (blockIndex: number) => void;
  /** Delete every selected block in batch mode. */
  onDeleteBlocks?: (blockIndexes: number[]) => void;
  /** When true, renders inside the unified sidebar rather than as a floating drawer. */
  embedded?: boolean;
  /** Copy active block definition to clipboard as JSON. */
  onCopyBlockJson?: () => void;
  /** Paste active block definition from clipboard JSON. */
  onPasteBlockJson?: () => void;
  /** Why the page cannot accept a write right now (loading or unreadable document). */
  applyBlockedReason?: string;
}
