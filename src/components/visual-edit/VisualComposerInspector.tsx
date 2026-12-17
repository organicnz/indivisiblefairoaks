'use client';

import { useId, useRef } from 'react';
import { Editor } from '@/components/editor';
import { ComposerInspectorNotices } from './ComposerInspectorNotices';
import { ComposerInspectorPanels } from './ComposerInspectorPanels';
import { DevicePreviewFrame, InspectorFooter, InspectorHeader, InspectorTabBar } from './composer';
import type { VisualComposerInspectorProps } from './composer-inspector-contract';
import { cycleMarginValue, cyclePaddingValue } from './composer-inspector-model';
import { handleComposerInspectorPanelKeyDown } from './composer-inspector-panel-keyboard';
import { useComposerInspectorActions } from './useComposerInspectorActions';
import { useComposerInspectorDraft } from './useComposerInspectorDraft';
import { useComposerInspectorGuards } from './useComposerInspectorGuards';
import { useComposerInspectorShortcuts } from './useComposerInspectorShortcuts';
import { useComposerInspectorUi } from './useComposerInspectorUi';

export type {
  VisualComposerBackground,
  VisualComposerBorder,
  VisualComposerBoxModel,
  VisualComposerBoxModelTab,
  VisualComposerCivicPreset,
  VisualComposerColumnPreset,
  VisualComposerColumnSlot,
  VisualComposerDevice,
  VisualComposerEffects,
  VisualComposerLayout,
  VisualComposerMode,
  VisualComposerMotion,
  VisualComposerMotionTab,
  VisualComposerPreset,
  VisualComposerPresetCategory,
  VisualComposerResponsive,
  VisualComposerSection,
  VisualComposerSectionPreset,
  VisualComposerSectionTab,
  VisualComposerStyles,
  VisualComposerTab,
  VisualComposerThemeMode,
  VisualComposerTransform,
  VisualComposerTypography,
  VisualComposerTypographyTab,
} from '@/types/unified';
export {
  compileClassNames,
  DEFAULT_VC_STYLES,
  getStylesClipboard,
  setStylesClipboard,
} from './composer';
export type {
  VisualComposerInspectorProps,
  VisualComposerSaveResult,
} from './composer-inspector-contract';
export { readComposerStylesFromBlock } from './composer-style-model';

/**
 * The composer inspector shell.
 *
 * `useComposerInspectorUi` owns UI state and tab coherence,
 * `useComposerInspectorDraft` wires the undoable draft, compiled classes and
 * live preview, `useComposerInspectorGuards` owns leaving (close, discard,
 * navigation), `useComposerInspectorActions` owns the write path and style
 * actions, `useComposerInspectorShortcuts` owns the window keyboard/focus
 * contract, `composer-inspector-panel-keyboard.ts` owns panel-local keys,
 * `ComposerInspectorNotices` owns the status banners, and
 * `ComposerInspectorPanels` selects the studio for the active tab.
 *
 * What is left here is composition: header, notices, tab strip, mini preview,
 * footer and the one location where the draft becomes a block write.
 */
export function VisualComposerInspector({
  embedded = false,
  open,
  onClose,
  block,
  blockIndex,
  recoveryScope,
  onSaveBlock,
  onSaveBlocks,
  selectedBlockIndexes = [],
  selectedBlockTargets = [],
  expectedSelectedCount = 0,
  takenAnchorIds = [],
  onLocateBlock,
  onNavigateBlock,
  onMoveBlock,
  canNavigatePrevious = false,
  canNavigateNext = false,
  initialMode = 'block',
  keepOpenOnApplyInitial = false,
  closeRequest = 0,
  onCloseRequestCanceled,
  onPreviewChange,
  onDeleteBlock,
  onDeleteBlocks,
  onCopyBlockJson,
  onPasteBlockJson,
  applyBlockedReason,
}: VisualComposerInspectorProps) {
  const isBatchMode = selectedBlockIndexes.length > 1;

  const {
    inspectorMode,
    setInspectorMode,
    activeTab,
    setActiveTab,
    hasCopiedStyles,
    setHasCopiedStyles,
    isSidesLinked,
    setIsSidesLinked,
    previewDevice,
    setPreviewDevice,
    previewTheme,
    setPreviewTheme,
    jsonConfigDraft,
    setJsonConfigDraft,
    keepOpenOnApply,
    setKeepOpenOnApply,
    excludedTabs,
    visibleTabs,
  } = useComposerInspectorUi({
    initialMode,
    keepOpenOnApplyInitial,
    isBatchMode,
  });

  const {
    styles,
    currentBlock,
    sessionKey,
    designDirty,
    dirty,
    changedGroups,
    updateStyles,
    updateCurrentBlock,
    revertChangedGroup,
    undo: handleVcUndo,
    redo: handleVcRedo,
    canUndo: canVcUndo,
    canRedo: canVcRedo,
    discardDraft,
    adoptAppliedDraft,
    recovered,
    acceptRecovery,
    discardRecovery,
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
  } = useComposerInspectorDraft({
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
  });

  /** The panel itself, for focus containment and for returning focus on close. */
  const asideRef = useRef<HTMLElement>(null);

  /** Ref to the first interactive element — "Block Element" mode button — for focus-on-open. */
  const firstFocusRef = useRef<HTMLButtonElement>(null);

  const titleId = useId();
  const descId = useId();
  /** The prefix the tab strip and its panels share, so `aria-controls` resolves. */
  const tabIdBase = useId();

  const {
    confirmDiscard,
    requestClose,
    requestNavigation,
    handleConfirmDiscard,
    handleDismissDiscard,
  } = useComposerInspectorGuards({
    open,
    sessionKey,
    dirty,
    onClose,
    onNavigateBlock,
    onCloseRequestCanceled,
    closeRequest,
    discardDraft,
  });

  const {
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
  } = useComposerInspectorActions({
    currentBlock,
    styles,
    inspectorMode,
    applyDisabled,
    isBatchMode,
    selectedBlockIndexes,
    selectedBlockTargets,
    shortcutsActive: open && currentBlock !== null && blockIndex !== null,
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
    undo: handleVcUndo,
    redo: handleVcRedo,
    blockIndex,
  });

  useComposerInspectorShortcuts({
    open,
    inspectorMode,
    visibleTabs,
    setActiveTab,
    confirmDiscard,
    requestClose,
    requestNavigation,
    handleDismissDiscard,
    onNavigateBlock,
    onMoveBlock,
    isBatchMode,
    asideRef,
    firstFocusRef,
    applyShortcutRef,
    undoShortcutRef,
    redoShortcutRef,
  });

  if (!open || !currentBlock || blockIndex === null) return null;

  /** Leaving for a neighbouring block is still leaving: it asks the same way. */
  const handleNavigate = onNavigateBlock
    ? (direction: 'previous' | 'next') => requestNavigation(direction)
    : undefined;

  return (
    <aside
      ref={asideRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      tabIndex={-1}
      onKeyDown={(e) => handleComposerInspectorPanelKeyDown(e, asideRef, handleApply)}
      className={
        embedded
          ? 'flex h-full w-full flex-col bg-slate-950/95 text-white pointer-events-auto overflow-hidden overscroll-contain'
          : 'fixed inset-y-0 right-0 z-[10010] flex w-full max-w-md flex-col border-l border-white/20 bg-slate-950/95 text-white shadow-2xl backdrop-blur-2xl animate-in slide-in-from-right duration-200 pointer-events-auto overscroll-contain'
      }
    >
      {/* Drawer Header & Mode Switcher */}
      <InspectorHeader
        titleId={titleId}
        descId={descId}
        blockIndex={blockIndex}
        blockType={currentBlock.type}
        inspectorMode={inspectorMode}
        setInspectorMode={setInspectorMode}
        hasCopiedStyles={hasCopiedStyles}
        onCopyStyles={handleCopyStyles}
        onPasteStyles={handlePasteStyles}
        onResetStyles={handleResetStyles}
        onCopyBlockJson={writesBlocked ? undefined : onCopyBlockJson}
        onPasteBlockJson={writesBlocked ? undefined : onPasteBlockJson}
        onClose={requestClose}
        firstFocusRef={firstFocusRef}
        isBatchMode={isBatchMode}
        selectedCount={selectedBlockIndexes.length}
        blockLabel={currentBlockLabel}
        onLocate={onLocateBlock ? () => onLocateBlock(blockIndex) : undefined}
        onNavigate={isBatchMode ? undefined : handleNavigate}
        canNavigatePrevious={canNavigatePrevious}
        canNavigateNext={canNavigateNext}
        onMoveBlock={writesBlocked ? undefined : onMoveBlock}
        canMoveUp={canNavigatePrevious}
        canMoveDown={canNavigateNext}
        onDeleteBlock={
          !writesBlocked && (onDeleteBlock || onDeleteBlocks)
            ? handleDeleteFromInspector
            : undefined
        }
      />

      <ComposerInspectorNotices
        recovered={recovered}
        onAcceptRecovery={acceptRecovery}
        onDiscardRecovery={discardRecovery}
        designDirty={designDirty}
        previewContentHtml={previewContentHtml}
        showLivePreviewStatus={Boolean(onPreviewChange)}
        removedTargetCount={removedTargetCount}
        isBatchMode={isBatchMode}
        selectedBlockIndexes={selectedBlockIndexes}
        selectedBlockTargets={selectedBlockTargets}
      />

      {/* Tabs Navigation (Block Mode) */}
      {inspectorMode === 'block' && (
        <InspectorTabBar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          excludedTabs={excludedTabs}
          idBase={tabIdBase}
        />
      )}

      {/* Live Mini Preview Box with Responsive Viewport Device Switcher */}
      <DevicePreviewFrame
        inspectorMode={inspectorMode}
        previewDevice={previewDevice}
        setPreviewDevice={setPreviewDevice}
        previewTheme={previewTheme}
        setPreviewTheme={setPreviewTheme}
        compiledClassNames={previewClassNames}
        currentBlock={currentBlock}
        styles={styles}
      />

      {/* Tab Content Panels */}
      <div className="flex-1 overflow-y-auto overscroll-contain touch-manipulation p-5 space-y-5 text-xs">
        <Editor.HistoryProvider
          canUndo={canVcUndo}
          canRedo={canVcRedo}
          onUndo={handleVcUndo}
          onRedo={handleVcRedo}
        >
          <ComposerInspectorPanels
            tabs={{ activeTab, tabIdBase }}
            content={{ currentBlock, setCurrentBlock: updateCurrentBlock }}
            design={{
              inspectorMode,
              styles,
              setStyles: updateStyles,
              compiledClassNames,
              onApplyPreset: handleApplyPreset,
              isSidesLinked,
              setIsSidesLinked,
              cycleMarginValue,
              cyclePaddingValue,
              isBatchMode,
              anchorIdValue,
              anchorConflict,
            }}
            code={{
              currentBlock,
              setCurrentBlock: updateCurrentBlock,
              styles,
              setStyles: updateStyles,
              jsonConfigDraft,
              setJsonConfigDraft,
              onExportJson: handleExportJson,
              onImportJson: handleImportJson,
            }}
          />
        </Editor.HistoryProvider>
      </div>

      {/* Drawer Footer Actions */}
      <InspectorFooter
        inspectorMode={inspectorMode}
        onResetStyles={handleResetStyles}
        onClose={requestClose}
        onApply={handleApply}
        applyDisabled={applyDisabled}
        applyDisabledReason={applyBlockedReason}
        isBatchMode={isBatchMode}
        selectedCount={selectedBlockIndexes.length}
        keepOpenOnApply={keepOpenOnApply}
        onToggleKeepOpen={() => setKeepOpenOnApply((prev) => !prev)}
        onUndo={handleVcUndo}
        onRedo={handleVcRedo}
        canUndo={canVcUndo}
        canRedo={canVcRedo}
        dirty={dirty}
        changedGroups={changedGroups}
        onRevertGroup={revertChangedGroup}
        confirmDiscard={confirmDiscard}
        onConfirmDiscard={handleConfirmDiscard}
        onDismissDiscard={handleDismissDiscard}
      />
    </aside>
  );
}
