'use client';

import { type Dispatch, type RefObject, type SetStateAction, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import type { Block } from '@/lib/blocks';
import type { VisualComposerMode, VisualComposerStyles } from '@/types/unified';
import type { StylePreset } from './composer';
import { patchComposerStyles } from './composer/style-updates';
import { exportComposerDesignJson, importComposerDesignJson } from './composer-design-json';
import type {
  ComposerInspectorBlockTarget,
  VisualComposerSaveResult,
} from './composer-inspector-contract';
import {
  cloneStyles,
  compileEffectiveCustomStyle,
  composeDraftBlock,
} from './composer-style-model';
import {
  copyComposerStyles,
  pasteComposerStyles,
  resetComposerStyles,
} from './composer-style-transfer';
import type { ComposerDraftSession } from './useComposerDraftSession';

export interface ComposerInspectorActionsOptions {
  currentBlock: Block | null;
  styles: VisualComposerStyles;
  inspectorMode: VisualComposerMode;
  applyDisabled: boolean;
  isBatchMode: boolean;
  selectedBlockIndexes: number[];
  selectedBlockTargets: readonly ComposerInspectorBlockTarget[];
  /** Match the original render guard: no shortcut handler is published while the panel is hidden. */
  shortcutsActive: boolean;
  compiledClassNames: string;
  batchClassNames: string;
  keepOpenOnApply: boolean;
  onSaveBlock: (
    updatedBlock: Block,
    customClasses?: string,
    anchorId?: string,
    customStyle?: string
  ) => VisualComposerSaveResult;
  onSaveBlocks?: (
    updatedBlock: Block,
    blockIndexes: number[],
    customClasses?: string,
    anchorId?: string,
    customStyle?: string
  ) => VisualComposerSaveResult;
  onClose: () => void;
  onDeleteBlock?: (blockIndex: number) => void;
  onDeleteBlocks?: (blockIndexes: number[]) => void;
  clearPreview: () => void;
  adoptAppliedDraft: ComposerDraftSession['adoptAppliedDraft'];
  updateStyles: Dispatch<SetStateAction<VisualComposerStyles>>;
  setHasCopiedStyles: (value: boolean) => void;
  setJsonConfigDraft: (value: string) => void;
  jsonConfigDraft: string;
  undo: () => void;
  redo: () => void;
  blockIndex: number | null;
}

export interface ComposerInspectorActions {
  applyShortcutRef: RefObject<() => void>;
  undoShortcutRef: RefObject<() => void>;
  redoShortcutRef: RefObject<() => void>;
  handleApply: () => void;
  handleDeleteFromInspector: () => void;
  handleApplyPreset: (preset: StylePreset) => void;
  handleCopyStyles: () => void;
  handlePasteStyles: () => void;
  handleResetStyles: () => void;
  handleExportJson: () => void;
  handleImportJson: (rawJson?: unknown) => void;
}

/**
 * The inspector's write and style-action handlers: Apply (single and batch),
 * delete, presets, style transfer and design JSON exchange.
 *
 * Shortcut refs expose the latest handlers to the capture-phase keyboard layer
 * without re-registering a listener on every keystroke.
 */
export function useComposerInspectorActions({
  currentBlock,
  styles,
  inspectorMode,
  applyDisabled,
  isBatchMode,
  selectedBlockIndexes,
  selectedBlockTargets,
  shortcutsActive,
  compiledClassNames,
  batchClassNames,
  keepOpenOnApply,
  onSaveBlock,
  onSaveBlocks,
  onClose,
  onDeleteBlock,
  onDeleteBlocks,
  clearPreview,
  adoptAppliedDraft,
  updateStyles,
  setHasCopiedStyles,
  setJsonConfigDraft,
  jsonConfigDraft,
  undo,
  redo,
  blockIndex,
}: ComposerInspectorActionsOptions): ComposerInspectorActions {
  /*
   * Document shortcuts are handled by a window-capture listener. That listener
   * is registered before `handleApply` exists, and these handlers change with
   * the draft, so it reads the latest one through refs rather than
   * re-registering on every keystroke.
   */
  const applyShortcutRef = useRef<() => void>(() => {});
  const undoShortcutRef = useRef<() => void>(() => {});
  const redoShortcutRef = useRef<() => void>(() => {});

  const handleDeleteFromInspector = useCallback(() => {
    clearPreview();
    if (isBatchMode && selectedBlockIndexes.length > 0 && onDeleteBlocks) {
      onDeleteBlocks(selectedBlockIndexes);
      return;
    }
    if (blockIndex !== null && onDeleteBlock) {
      onDeleteBlock(blockIndex);
    }
  }, [clearPreview, isBatchMode, selectedBlockIndexes, blockIndex, onDeleteBlock, onDeleteBlocks]);

  const handleApply = () => {
    if (!currentBlock || applyDisabled) return;

    const finalBlock = composeDraftBlock(currentBlock, styles);

    const effectiveCustomStyle = compileEffectiveCustomStyle(styles, inspectorMode) || undefined;

    const accepted =
      isBatchMode && onSaveBlocks && selectedBlockIndexes.length > 1
        ? onSaveBlocks(
            finalBlock,
            selectedBlockIndexes,
            batchClassNames,
            // An anchor id identifies one element. Reusing it across a batch
            // would mint duplicate ids, so batch styling never writes one.
            undefined,
            // Hand-authored CSS belongs to the primary block. Design controls
            // already travel as classes; copying this string would overwrite
            // every target's own inline style.
            undefined
          )
        : onSaveBlock(
            finalBlock,
            compiledClassNames,
            styles.anchorId.trim() || undefined,
            effectiveCustomStyle
          );

    /*
     * A page can refuse the write — a duplicate anchor id is the case this
     * exists for. Closing over that refusal would lose the edits *and* the
     * reason they were refused, so the panel stays exactly as it is.
     */
    if (accepted === false) return;

    /*
     * Remember what was written, against every block it was written to. A batch
     * receives one compiled class string, so one memory describes all of them;
     * identity (anchor, badge, code) is re-read from each block's own markup
     * when it is reopened.
     */
    adoptAppliedDraft(
      finalBlock,
      { mode: inspectorMode, styles: cloneStyles(styles) },
      selectedBlockTargets.map((target) => target.id).filter((id): id is string => Boolean(id))
    );

    if (!keepOpenOnApply) {
      onClose();
    }
  };

  // The capture listener is registered before this function exists, so it gets
  // the current draft through refs. Assigning during render keeps the next key
  // press pointed at the styles and block on screen now; a hidden panel keeps
  // the refs untouched, matching the original early return.
  if (shortcutsActive) {
    applyShortcutRef.current = handleApply;
    undoShortcutRef.current = undo;
    redoShortcutRef.current = redo;
  }

  const handleApplyPreset = (preset: StylePreset) => {
    const applied = preset.apply();
    updateStyles((prev) => patchComposerStyles(prev, applied));
    toast.success(`Applied ${preset.name} preset`);
  };

  const handleCopyStyles = () => {
    copyComposerStyles(styles, setHasCopiedStyles);
  };

  const handlePasteStyles = () => {
    pasteComposerStyles(updateStyles);
  };

  const handleResetStyles = () => {
    resetComposerStyles(updateStyles);
  };

  const handleExportJson = () => {
    exportComposerDesignJson(styles, setJsonConfigDraft);
  };

  const handleImportJson = (rawJson?: unknown) => {
    importComposerDesignJson(rawJson, jsonConfigDraft, updateStyles);
  };

  return {
    applyShortcutRef,
    undoShortcutRef,
    redoShortcutRef,
    handleApply,
    handleDeleteFromInspector,
    handleApplyPreset,
    handleCopyStyles,
    handlePasteStyles,
    handleResetStyles,
    handleExportJson,
    handleImportJson,
  };
}
