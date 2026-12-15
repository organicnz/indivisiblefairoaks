'use client';

import { AlertTriangle, Eye } from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import { DraftRecoveryNotice } from '@/components/admin/editorial/DraftRecoveryNotice';
import { Editor } from '@/components/editor';
import { getFocusableElements } from '@/components/ui/focusable';
import type { Block } from '@/lib/blocks';
import type { ThemeMode } from '@/lib/theme';
import { sectionLabelForBlock } from '@/lib/visual-sections';

import type { VisualComposerDevice, VisualComposerMode, VisualComposerTab } from '@/types/unified';
import { ComposerInspectorPanels } from './ComposerInspectorPanels';
import {
  compileClassNames,
  DEFAULT_VC_STYLES,
  DevicePreviewFrame,
  getStylesClipboard,
  INSPECTOR_TABS,
  InspectorFooter,
  InspectorHeader,
  InspectorTabBar,
  type StylePreset,
  setStylesClipboard,
} from './composer';
import {
  cloneStyles,
  compileBatchClassNames,
  compileEffectiveCustomStyle,
  composeDraftBlock,
  readComposerStylesFromBlock,
} from './composer-style-model';
import { useBeforeUnloadWarning } from './useBeforeUnloadWarning';
import { useComposerDraftPreview } from './useComposerDraftPreview';
import { useComposerDraftSession } from './useComposerDraftSession';
import { useComposerInspectorGuards } from './useComposerInspectorGuards';
import { useComposerInspectorShortcuts } from './useComposerInspectorShortcuts';
import type { ComposerDraftPreview } from './useComposerPagePreview';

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
  readComposerStylesFromBlock,
  setStylesClipboard,
};

/**
 * What a save handler reports back.
 *
 * `false` is the one meaningful refusal: the page declined the write. `true`
 * and `undefined` both mean it happened, because most handlers are `void` and
 * an async refactor should not silently stop closing the panel.
 */
export type VisualComposerSaveResult = boolean | undefined;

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
  selectedBlockTargets?: readonly { index: number; id?: string; label: string; type: string }[];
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

/**
 * The composer inspector: one shell over five modules, each with one job.
 *
 * `useComposerDraftSession` owns the draft and its undo stack,
 * `useComposerDraftPreview` reports the draft to the page that paints it,
 * `useComposerInspectorGuards` owns leaving (close, discard, navigation),
 * `useComposerInspectorShortcuts` owns the keyboard and focus contract, and
 * `ComposerInspectorPanels` selects the studio for the active tab.
 *
 * What is left here is the surface an operator touches and the one apply path:
 * header, status banners, tab strip, mini preview, footer, and the write that
 * turns the draft into a block. That is why "dirty", "saved" and "applied"
 * have one definition each rather than four.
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
  const [inspectorMode, setInspectorMode] = useState<VisualComposerMode>(initialMode);
  const [activeTab, setActiveTab] = useState<VisualComposerTab>('content');
  const [hasCopiedStyles, setHasCopiedStyles] = useState<boolean>(Boolean(getStylesClipboard()));
  const [isSidesLinked, setIsSidesLinked] = useState<boolean>(true);
  const [previewDevice, setPreviewDevice] = useState<VisualComposerDevice>('desktop');
  const [previewTheme, setPreviewTheme] = useState<ThemeMode>('system');
  const [jsonConfigDraft, setJsonConfigDraft] = useState<string>('');

  /** Whether applying styles keeps the inspector open instead of closing it. */
  const [keepOpenOnApply, setKeepOpenOnApply] = useState(keepOpenOnApplyInitial);

  /*
   * Document shortcuts are handled by a window-capture listener. That listener
   * is registered before `handleApply` exists, and these handlers change with
   * the draft, so it reads the latest one through refs rather than
   * re-registering on every keystroke.
   */
  const applyShortcutRef = useRef<() => void>(() => {});
  const undoShortcutRef = useRef<() => void>(() => {});
  const redoShortcutRef = useRef<() => void>(() => {});

  const {
    styles,
    currentBlock,
    sessionKey,
    designDirty,
    contentDirty,
    badgeDirty,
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
  } = useComposerDraftSession({ block, open, recoveryScope });

  /*
   * The page-level guard sees only the saved document body; this panel's draft
   * lives here until Apply. Guard the visible draft on its own.
   */
  useBeforeUnloadWarning(open && block !== null && dirty);

  /** The panel itself, for focus containment and for returning focus on close. */
  const asideRef = useRef<HTMLElement>(null);

  /** Ref to the first interactive element — "Block Element" mode button — for focus-on-open. */
  const firstFocusRef = useRef<HTMLButtonElement>(null);

  const isBatchMode = selectedBlockIndexes.length > 1;

  /** The compiled draft, shared by the mini preview and the live page preview. */
  const compiledClassNames = useMemo(
    () => compileClassNames(inspectorMode, styles),
    [inspectorMode, styles]
  );
  /** The primary block's own classes and CSS stay on that block in a batch. */
  const batchClassNames = useMemo(
    () => compileBatchClassNames(styles, inspectorMode),
    [inspectorMode, styles]
  );
  const previewClassNames = isBatchMode ? batchClassNames : compiledClassNames;

  const { previewContentHtml, clearPreview } = useComposerDraftPreview({
    open,
    dirty,
    designDirty,
    contentDirty,
    badgeDirty,
    inspectorMode,
    isBatchMode,
    currentBlock,
    styles,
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
  const applyDisabled = writesBlocked || (!isBatchMode && !dirty);

  /**
   * Blocks the batch was opened for that are no longer on the page.
   *
   * The selection is held by id, so deleting a block behind the open panel
   * shortens the live list with no signal at all. This is the difference
   * between what the operator chose and what the write will touch.
   */
  const removedTargetCount = Math.max(0, expectedSelectedCount - selectedBlockIndexes.length);

  /** The anchor id being typed is one another block already owns. */
  const anchorIdValue = styles.anchorId.trim();
  const anchorConflict =
    !isBatchMode &&
    anchorIdValue.length > 0 &&
    takenAnchorIds.some((id) => id.toLowerCase() === anchorIdValue.toLowerCase());

  /** The block under edit, as the page names it, for the header readout. */
  const currentBlockLabel = useMemo(
    () => (currentBlock ? sectionLabelForBlock(currentBlock) : ''),
    [currentBlock]
  );

  /** Batch styling is design-only; body copy and code stay per block. */
  const excludedTabs = useMemo<VisualComposerTab[]>(
    () => (isBatchMode ? ['content', 'code'] : []),
    [isBatchMode]
  );
  const visibleTabs = useMemo(
    () => INSPECTOR_TABS.filter((tab) => !excludedTabs.includes(tab.id as VisualComposerTab)),
    [excludedTabs]
  );

  const titleId = useId();
  const descId = useId();
  /** The prefix the tab strip and its panels share, so `aria-controls` resolves. */
  const tabIdBase = useId();

  // Sync mode if initialMode prop updates
  useEffect(() => {
    setInspectorMode(initialMode);
  }, [initialMode]);

  // Batch mode has no Content or Code tab. If one was active when the operator
  // added a second block to the selection, land on a tab that still exists.
  useEffect(() => {
    if (isBatchMode && excludedTabs.includes(activeTab)) {
      setActiveTab(excludedTabs.includes('content') ? 'presets' : 'design');
    }
  }, [isBatchMode, excludedTabs, activeTab]);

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

  if (!open || !currentBlock || blockIndex === null) return null;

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
  // press pointed at the styles and block on screen now.
  applyShortcutRef.current = handleApply;
  undoShortcutRef.current = handleVcUndo;
  redoShortcutRef.current = handleVcRedo;

  /** Leaving for a neighbouring block is still leaving: it asks the same way. */
  const handleNavigate = onNavigateBlock
    ? (direction: 'previous' | 'next') => requestNavigation(direction)
    : undefined;

  /**
   * Composer-local shortcuts. They stop propagation so the overlay's document
   * history (⌘Z) does not also fire: while the inspector is open, ⌘Z means
   * "undo this style change", not "undo the whole page".
   */
  const handleInspectorKeyDown = (e: ReactKeyboardEvent) => {
    const target = e.target as HTMLElement;

    /*
     * Tab is contained by the panel.
     *
     * The composer covers the page while it is open, so letting Tab walk into
     * the content behind it is a way to lose the keyboard entirely: focus lands
     * on something the operator cannot see. Wrapping at both ends is the whole
     * of the containment.
     */
    if (e.key === 'Tab') {
      const root = asideRef.current;
      if (!root) return;
      const focusable = getFocusableElements(root);
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && (active === first || !active || !root.contains(active))) {
        e.preventDefault();
        last.focus();
      }
      return;
    }

    const typing =
      target.tagName === 'INPUT' ||
      target.tagName === 'TEXTAREA' ||
      target.tagName === 'SELECT' ||
      target.isContentEditable;
    const mod = e.metaKey || e.ctrlKey;
    const key = e.key.toLowerCase();

    /*
     * Document shortcuts are deliberately not repeated here: the window-capture
     * layer above owns them whether the event starts in a field, on the panel
     * chrome, or on the page. This handler owns the keys native to the panel's
     * own controls.
     */
    if (typing) return;

    if (!mod) return;

    if (key === 'enter') {
      e.preventDefault();
      e.stopPropagation();
      handleApply();
    }
  };

  const handleApplyPreset = (preset: StylePreset) => {
    const applied = preset.apply();
    updateStyles((prev) => ({
      ...prev,
      ...applied,
    }));
    toast.success(`Applied ${preset.name} preset`);
  };

  const handleCopyStyles = () => {
    setStylesClipboard({ ...styles });
    setHasCopiedStyles(true);
    toast.success('Block styles copied to clipboard');
  };

  const handlePasteStyles = () => {
    const cb = getStylesClipboard();
    if (!cb) {
      toast.error('Clipboard is empty. Copy styles from a block first.');
      return;
    }
    updateStyles({ ...cb });
    toast.success('Styles pasted to active block');
  };

  const handleResetStyles = () => {
    /*
     * Reset the design, not the block's identity. `DEFAULT_VC_STYLES` has an
     * empty anchor and no custom code, so applying it wholesale would delete an
     * in-page link target and hand-written CSS — two things the Code tab owns
     * and this button does not claim to.
     */
    updateStyles((prev) => ({
      ...DEFAULT_VC_STYLES,
      // An anchor id is a link target, not a look. Clearing it here would break
      // every in-page link that points at the block, silently.
      anchorId: prev.anchorId,
    }));
    toast.success('Design reset — anchor id kept');
  };

  const handleExportJson = () => {
    const jsonStr = JSON.stringify(styles, null, 2);
    setJsonConfigDraft(jsonStr);
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(jsonStr)
        .then(() => {
          toast.success('Design configuration copied to clipboard as JSON');
        })
        .catch(() => {
          toast.success('Design configuration generated in Code tab');
        });
    } else {
      toast.success('Design configuration generated in Code tab');
    }
  };

  const handleImportJson = (rawJson?: unknown) => {
    const toParse = typeof rawJson === 'string' ? rawJson : jsonConfigDraft;
    if (!toParse || typeof toParse !== 'string' || !toParse.trim()) {
      toast.error('Please paste valid JSON configuration first');
      return;
    }
    try {
      const parsed = JSON.parse(toParse);
      if (typeof parsed === 'object' && parsed !== null) {
        updateStyles((prev) => ({
          ...prev,
          ...parsed,
          section: { ...prev.section, ...parsed.section },
          typography: { ...prev.typography, ...parsed.typography },
          border: { ...prev.border, ...parsed.border },
          background: { ...prev.background, ...parsed.background },
          layout: { ...prev.layout, ...parsed.layout },
          effects: { ...prev.effects, ...parsed.effects },
          motion: { ...prev.motion, ...parsed.motion },
          transform: { ...prev.transform, ...parsed.transform },
          responsive: { ...prev.responsive, ...parsed.responsive },
        }));
        toast.success('Design configuration imported successfully');
      }
    } catch {
      toast.error('Invalid JSON design format');
    }
  };

  // Helper to cycle margin values
  const cycleMarginValue = (
    current: string,
    axis: 'vertical' | 'horizontal' = 'vertical'
  ): string => {
    const sequence =
      axis === 'horizontal'
        ? ['', 'mx-2', 'mx-4', 'mx-6', 'mx-auto']
        : ['', 'my-2', 'my-4', 'my-6', 'my-8', 'my-12'];
    const idx = sequence.indexOf(current);
    return sequence[(idx + 1) % sequence.length] || '';
  };

  // Helper to cycle padding values
  const cyclePaddingValue = (
    current: string,
    axis: 'vertical' | 'horizontal' = 'vertical'
  ): string => {
    const sequence =
      axis === 'horizontal'
        ? ['', 'px-2', 'px-4', 'px-6', 'px-8', 'px-12']
        : ['', 'p-2', 'p-4', 'p-6', 'p-8', 'p-12'];
    const idx = sequence.indexOf(current);
    return sequence[(idx + 1) % sequence.length] || '';
  };

  return (
    <aside
      ref={asideRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={descId}
      tabIndex={-1}
      onKeyDown={handleInspectorKeyDown}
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

      {/*
        The page is the preview now. Say so while the draft is live, and say
        the part that matters: this is a draft, not a write. An operator who does
        not know the difference is one Esc away from a scare they did not earn.
        The last sentence is the honest part: the preview paints copy, classes,
        inline theme and the badge, but inline CSS on a block that will be
        wrapped, and the anchor id, only exist after the save.

        The gate is "something is painted", not "something is dirty". A copy
        draft on markup with no single root has nothing to paint, and a banner
        that claimed otherwise would be the bug this line exists to avoid.
      */}
      {(designDirty || previewContentHtml !== null) && onPreviewChange ? (
        <p
          data-testid="composer-live-preview-status"
          className="flex items-center gap-1.5 border-b border-emerald-400/20 bg-emerald-500/[0.07] px-5 py-1.5 text-[10px] font-semibold text-emerald-200"
        >
          <Eye size={11} className="shrink-0" aria-hidden="true" />
          <span>
            Previewing on the page — nothing is saved until you apply. Inline CSS and anchor id
            apply on save.
          </span>
        </p>
      ) : null}

      {recovered ? (
        <DraftRecoveryNotice
          tone="dark"
          recovered={recovered}
          onAccept={acceptRecovery}
          onDiscard={discardRecovery}
          className="mx-4 mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-sky-400/40 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-100"
        />
      ) : null}

      {/* A batch that lost a block says so, instead of quietly styling fewer. */}
      {removedTargetCount > 0 ? (
        <p
          role="status"
          className="flex items-start gap-1.5 border-b border-rose-400/30 bg-rose-500/10 px-5 py-2 text-[10px] leading-relaxed text-rose-200"
        >
          <AlertTriangle size={11} className="mt-0.5 shrink-0" />
          <span>
            {removedTargetCount === 1
              ? '1 of the blocks you chose is'
              : `${removedTargetCount} of the blocks you chose are`}{' '}
            no longer on the page and will not be styled.
          </span>
        </p>
      ) : null}

      {/* Batch styling applies design controls only: the content and code tabs
          are hidden, and this says why rather than leaving a silent omission. */}
      {isBatchMode ? (
        <div className="border-b border-accent-gold/20 bg-accent-gold/[0.06] px-5 py-2 text-[10px] leading-relaxed text-accent-gold">
          <p>
            Batch styling applies design controls to all {selectedBlockIndexes.length} blocks. Each
            block keeps its own copy, anchor id and code.
          </p>

          {/* The scope, not merely the size of it. */}
          {selectedBlockTargets.length > 0 ? (
            <ul className="mt-1.5 flex flex-wrap gap-1" aria-label="Blocks this batch will style">
              {selectedBlockTargets.slice(0, 4).map((target) => (
                <li
                  key={target.index}
                  data-testid="batch-target"
                  className="inline-flex max-w-[190px] items-center gap-1 rounded-full border border-accent-gold/30 bg-slate-950/40 px-2 py-0.5"
                >
                  <span className="shrink-0 text-[9px] font-black uppercase tracking-wider text-accent-gold/80">
                    {target.type}
                  </span>
                  <span className="truncate text-[10px] text-slate-200">{target.label}</span>
                </li>
              ))}
              {selectedBlockTargets.length > 4 ? (
                <li className="inline-flex items-center rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                  +{selectedBlockTargets.length - 4} more
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>
      ) : null}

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
