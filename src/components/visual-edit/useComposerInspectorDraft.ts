'use client';

import { useMemo } from 'react';
import type { Block } from '@/lib/blocks';
import { sectionLabelForBlock } from '@/lib/visual-sections';
import type { VisualComposerMode } from '@/types/unified';
import { compileClassNames } from './composer';
import { hasAnchorIdConflict, removedBatchTargetCount } from './composer-inspector-model';
import { compileBatchClassNames } from './composer-style-model';
import { useBeforeUnloadWarning } from './useBeforeUnloadWarning';
import { useComposerDraftPreview } from './useComposerDraftPreview';
import { type ComposerDraftSession, useComposerDraftSession } from './useComposerDraftSession';
import type { ComposerDraftPreview } from './useComposerPagePreview';

export interface ComposerInspectorDraftOptions {
  block: Block | null;
  open: boolean;
  blockIndex: number | null;
  recoveryScope?: string;
  inspectorMode: VisualComposerMode;
  isBatchMode: boolean;
  selectedBlockIndexes: number[];
  expectedSelectedCount: number;
  takenAnchorIds: readonly string[];
  applyBlockedReason?: string;
  onPreviewChange?: (draft: ComposerDraftPreview | null) => void;
}

export interface ComposerInspectorDraftState extends ComposerDraftSession {
  isBatchMode: boolean;
  compiledClassNames: string;
  batchClassNames: string;
  previewClassNames: string;
  previewContentHtml: string | null;
  clearPreview: () => void;
  writesBlocked: boolean;
  applyDisabled: boolean;
  removedTargetCount: number;
  anchorIdValue: string;
  anchorConflict: boolean;
  currentBlockLabel: string;
}

/**
 * The inspector's draft wiring: undoable session state, compiled classes, the
 * live page preview, readiness flags and the header/badge readouts derived
 * from the draft.
 */
export function useComposerInspectorDraft({
  block,
  open,
  blockIndex,
  recoveryScope,
  inspectorMode,
  isBatchMode,
  selectedBlockIndexes,
  expectedSelectedCount,
  takenAnchorIds,
  applyBlockedReason,
  onPreviewChange,
}: ComposerInspectorDraftOptions): ComposerInspectorDraftState {
  const session = useComposerDraftSession({ block, open, recoveryScope });

  /*
   * The page-level guard sees only the saved document body; this panel's draft
   * lives here until Apply. Guard the visible draft on its own.
   */
  useBeforeUnloadWarning(open && block !== null && session.dirty);

  /** The compiled draft, shared by the mini preview and the live page preview. */
  const compiledClassNames = useMemo(
    () => compileClassNames(inspectorMode, session.styles),
    [inspectorMode, session.styles]
  );
  /** The primary block's own classes and CSS stay on that block in a batch. */
  const batchClassNames = useMemo(
    () => compileBatchClassNames(session.styles, inspectorMode),
    [inspectorMode, session.styles]
  );
  const previewClassNames = isBatchMode ? batchClassNames : compiledClassNames;

  const { previewContentHtml, clearPreview } = useComposerDraftPreview({
    open,
    dirty: session.dirty,
    designDirty: session.designDirty,
    contentDirty: session.contentDirty,
    badgeDirty: session.badgeDirty,
    inspectorMode,
    isBatchMode,
    currentBlock: session.currentBlock,
    styles: session.styles,
    compiledClassNames: previewClassNames,
    blockIndex,
    selectedBlockIndexes,
    onPreviewChange,
  });

  /**
   * Nothing changed, so there is nothing to write.
   *
   * A save here mints a revision identical to the one before it — noise in the
   * page's history and a toast that claims work which did not happen. Batch
   * mode is exempt: its baseline describes one block, so applying untouched
   * controls to the others is a real, deliberate act.
   */
  const writesBlocked = Boolean(applyBlockedReason);
  const applyDisabled = writesBlocked || (!isBatchMode && !session.dirty);

  /**
   * Blocks the batch was opened for that are no longer on the page.
   *
   * The selection is held by id, so deleting a block behind the open panel
   * shortens the live list with no signal at all. This is the difference
   * between what the operator chose and what the write will touch.
   */
  const removedTargetCount = removedBatchTargetCount(
    expectedSelectedCount,
    selectedBlockIndexes.length
  );

  /** The anchor id being typed is one another block already owns. */
  const anchorIdValue = session.styles.anchorId.trim();
  const anchorConflict = !isBatchMode && hasAnchorIdConflict(anchorIdValue, takenAnchorIds);

  /** The block under edit, as the page names it, for the header readout. */
  const currentBlockLabel = useMemo(
    () => (session.currentBlock ? sectionLabelForBlock(session.currentBlock) : ''),
    [session.currentBlock]
  );

  return {
    ...session,
    isBatchMode,
    compiledClassNames,
    batchClassNames,
    previewClassNames,
    previewContentHtml,
    clearPreview,
    writesBlocked,
    applyDisabled,
    removedTargetCount,
    anchorIdValue,
    anchorConflict,
    currentBlockLabel,
  };
}
