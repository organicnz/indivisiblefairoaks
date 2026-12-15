'use client';

import type { Block } from '@/lib/blocks';
import type { VisualComposerInspectorProps } from './VisualComposerInspector';

export interface VisualComposerPropsState {
  open: boolean;
  block: Block | null;
  blockIndex: number | null;
  selectedBlockIndexes: number[];
  selectedBlockTargets: VisualComposerInspectorProps['selectedBlockTargets'];
  expectedSelectedCount: number;
  takenAnchorIds: readonly string[];
  initialMode: 'block' | 'section';
  closeRequest: number;
  recoveryScope?: string;
  applyBlockedReason?: string;
  canNavigatePrevious: boolean;
  canNavigateNext: boolean;
}

export interface VisualComposerPropsActions {
  onClose: () => void;
  onSaveBlock: VisualComposerInspectorProps['onSaveBlock'];
  onSaveBlocks: VisualComposerInspectorProps['onSaveBlocks'];
  onLocateBlock: (blockIndex: number) => void;
  onNavigateBlock: (direction: 'previous' | 'next') => void;
  onMoveBlock: (direction: 'down' | 'up') => void;
  onPreviewChange: VisualComposerInspectorProps['onPreviewChange'];
  onCloseRequestCanceled: () => void;
  onDeleteBlock: (blockIndex: number) => void;
  onDeleteBlocks: (blockIndexes: number[]) => void;
  onCopyBlockJson: () => void;
  onPasteBlockJson: () => void;
}

export interface VisualComposerPropsInput {
  state: VisualComposerPropsState;
  actions: VisualComposerPropsActions;
}

/**
 * Build the inspector's contract from the current composer selection.
 *
 * The inspector is a controlled surface: it may request navigation, a write or
 * a close, but the overlay owns every state transition. Keeping this mapping in
 * one pure function makes the difference between "selected block" and "batch
 * target" explicit instead of an object literal inside the render.
 */
export function buildVisualComposerProps({
  state,
  actions,
}: VisualComposerPropsInput): VisualComposerInspectorProps {
  return {
    open: state.open,
    onClose: actions.onClose,
    block: state.block,
    blockIndex: state.blockIndex,
    recoveryScope: state.recoveryScope,
    onSaveBlock: actions.onSaveBlock,
    onSaveBlocks: actions.onSaveBlocks,
    selectedBlockIndexes: state.selectedBlockIndexes,
    selectedBlockTargets: state.selectedBlockTargets,
    expectedSelectedCount: state.expectedSelectedCount,
    takenAnchorIds: state.takenAnchorIds,
    onLocateBlock: actions.onLocateBlock,
    onNavigateBlock: actions.onNavigateBlock,
    onMoveBlock: actions.onMoveBlock,
    canNavigatePrevious: state.canNavigatePrevious,
    canNavigateNext: state.canNavigateNext,
    initialMode: state.initialMode,
    onPreviewChange: actions.onPreviewChange,
    closeRequest: state.closeRequest,
    onCloseRequestCanceled: actions.onCloseRequestCanceled,
    onDeleteBlock: actions.onDeleteBlock,
    onDeleteBlocks: actions.onDeleteBlocks,
    onCopyBlockJson: actions.onCopyBlockJson,
    onPasteBlockJson: actions.onPasteBlockJson,
    applyBlockedReason: state.applyBlockedReason,
  };
}
