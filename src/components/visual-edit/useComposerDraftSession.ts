'use client';

import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toast } from 'sonner';
import { useDraftRecovery } from '@/components/admin/editorial/useDraftRecovery';
import { useEditorHistory } from '@/components/admin/editorial/useEditorHistory';
import type { Block } from '@/lib/blocks';
import type { StoredDraft } from '@/lib/draft-recovery';
import type { VisualComposerStyles } from '@/types/unified';
import { DEFAULT_VC_STYLES } from './composer';
import {
  type ComposerSnapshot,
  type ComposerStyleMemory,
  readComposerStylesFromBlock,
  revertKeys,
} from './composer-style-model';

/**
 * The style groups the footer names when it reports unsaved work.
 *
 * Coarse on purpose: "Type" is something an operator recognises and can act
 * on; `typography.letterSpacing` is not. The exact fields ride in the title, so
 * the chip stays readable and the detail is still one hover away. Several keys
 * may share a label (the three badge fields), and they revert together.
 */
const VC_STYLE_GROUPS: readonly { key: keyof VisualComposerStyles; label: string }[] = [
  { key: 'typography', label: 'Type' },
  { key: 'margin', label: 'Margin' },
  { key: 'padding', label: 'Padding' },
  { key: 'layout', label: 'Layout' },
  { key: 'border', label: 'Border' },
  { key: 'background', label: 'Background' },
  { key: 'shadow', label: 'Shadow' },
  { key: 'effects', label: 'Effects' },
  { key: 'motion', label: 'Motion' },
  { key: 'animation', label: 'Animation' },
  { key: 'transform', label: 'Transform' },
  { key: 'responsive', label: 'Responsive' },
  { key: 'section', label: 'Section' },
  { key: 'anchorId', label: 'Anchor id' },
  { key: 'themeMode', label: 'Theme' },
  { key: 'customClasses', label: 'Custom classes' },
  { key: 'customStyle', label: 'Custom CSS' },
  { key: 'badgeText', label: 'Badge' },
  { key: 'badgeTone', label: 'Badge' },
  { key: 'badgePosition', label: 'Badge' },
];

/** A changed group: what the footer names, and which fields moved. */
export interface VisualComposerStyleChange {
  label: string;
  fields: string[];
}

/** The one "group" that is not a style: the block's own draft copy. */
const CONTENT_CHANGE_LABEL = 'Content';

/** `letterSpacing` reads better as `letter spacing` in a tooltip. */
const humanizeField = (field: string) => field.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase();

export interface ComposerDraftSessionOptions {
  /** The block the page is holding, or `null` when there is nothing to edit. */
  block: Block | null;
  /** Whether the panel is on screen. A closed panel starts a fresh session. */
  open: boolean;
  /** Local recovery scope, usually `composer:<page scope>:<block id>`. */
  recoveryScope?: string;
}

/**
 * The composer's draft and its history.
 *
 * One hook owns the three things that must never disagree: the draft the
 * operator is editing (`styles` + `currentBlock`), the state the page last
 * agreed to (`baseline` + the `block` prop), and the undo stack built from
 * them. `dirty`, the footer's changed groups and the undo stack are all
 * derived from the same pair, so "what would be saved", "what is unsaved" and
 * "what undo restores" cannot drift.
 */
export interface ComposerDraftSession {
  styles: VisualComposerStyles;
  currentBlock: Block | null;
  /**
   * The identity of this editing session. The guard hook keys its prompt on
   * this value, so a prompt and the draft it asks about cannot come apart.
   */
  sessionKey: string;
  designDirty: boolean;
  contentDirty: boolean;
  badgeDirty: boolean;
  dirty: boolean;
  changedGroups: VisualComposerStyleChange[];
  updateStyles: Dispatch<SetStateAction<VisualComposerStyles>>;
  updateCurrentBlock: (next: Block, intent?: string | null) => void;
  revertChangedGroup: (label: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Put the draft back to the state the page last agreed to. */
  discardDraft: () => void;
  /** A local unsaved composer draft found for this block, or null. */
  recovered: StoredDraft | null;
  /** Apply the recovered draft through history; never runs automatically. */
  acceptRecovery: () => void;
  /** Remove the recovered draft copy without applying it. */
  discardRecovery: () => void;
  /** Remove the stored local copy after a successful save. */
  clearRecoveryDraft: () => void;
  /**
   * Record a draft the page accepted, against every block it was written to.
   *
   * The block model has no style field, so a design exists only as the utility
   * classes on the wrapper. Remembering what this panel generated is how a
   * reopen reverses its own compiler instead of reading the whole applied
   * class string back as `customClasses` and emitting a second copy.
   */
  adoptAppliedDraft: (
    written: Block,
    memory: ComposerStyleMemory,
    targetIds: readonly string[]
  ) => void;
}

export function useComposerDraftSession({
  block,
  open,
  recoveryScope,
}: ComposerDraftSessionOptions): ComposerDraftSession {
  const [styles, setStyles] = useState<VisualComposerStyles>(DEFAULT_VC_STYLES);
  const [currentBlock, setCurrentBlock] = useState<Block | null>(block);

  /**
   * The styles the panel opened with, or last handed to the page.
   *
   * Kept as an object, not only as a signature, because the footer names *what*
   * is unsaved and can put one group back; a signature can only say "something".
   */
  const [baseline, setBaseline] = useState<VisualComposerStyles>(() => ({ ...DEFAULT_VC_STYLES }));
  const baselineSignature = useMemo(() => JSON.stringify(baseline), [baseline]);
  const stylesSignature = useMemo(() => JSON.stringify(styles), [styles]);
  const designDirty = stylesSignature !== baselineSignature;

  /**
   * Unsaved work is not only style work.
   *
   * The Content tab edits `currentBlock`, which reaches the page on the same
   * Save click — so typed copy is exactly as losable as a colour, and the guard
   * would be half a guard if it only counted the design controls.
   */
  const blockSignature = useMemo(() => (block ? JSON.stringify(block) : ''), [block]);
  const currentBlockSignature = useMemo(
    () => (currentBlock ? JSON.stringify(currentBlock) : ''),
    [currentBlock]
  );
  const contentDirty = currentBlockSignature !== '' && currentBlockSignature !== blockSignature;

  /**
   * The badge is a design control whose output is markup, not a class.
   *
   * It lives inside the block's HTML, so a badge draft has to reach the page
   * through the copy preview even when not a character of copy changed. Without
   * this the mini preview shows the new ribbon and the page keeps the old one.
   */
  const badgeDirty =
    styles.badgeText !== baseline.badgeText ||
    styles.badgeTone !== baseline.badgeTone ||
    styles.badgePosition !== baseline.badgePosition;
  const dirty = designDirty || contentDirty;

  /**
   * What the draft actually changes, grouped the way an operator thinks.
   *
   * Derived from the same baseline the dirty flag uses, so a chip cannot claim
   * a change the save would not write, or miss one it would.
   */
  const changedGroups = useMemo<VisualComposerStyleChange[]>(() => {
    const groups: VisualComposerStyleChange[] = contentDirty
      ? [{ label: CONTENT_CHANGE_LABEL, fields: ['text'] }]
      : [];
    const byLabel = new Map<string, string[]>();
    for (const { key, label } of VC_STYLE_GROUPS) {
      const before = baseline[key];
      const after = styles[key];
      if (JSON.stringify(before) === JSON.stringify(after)) continue;

      const fields = byLabel.get(label) ?? [];
      if (after !== null && typeof after === 'object' && !Array.isArray(after)) {
        const a = (before ?? {}) as Record<string, unknown>;
        const b = after as Record<string, unknown>;
        for (const field of new Set([...Object.keys(a), ...Object.keys(b)])) {
          if (JSON.stringify(a[field]) !== JSON.stringify(b[field])) {
            fields.push(humanizeField(field));
          }
        }
      }
      byLabel.set(label, fields.length > 0 ? fields : [humanizeField(String(key))]);
    }
    return [...groups, ...[...byLabel].map(([label, fields]) => ({ label, fields }))];
  }, [contentDirty, styles, baseline]);

  const stylesRef = useRef(styles);
  stylesRef.current = styles;

  const baselineRef = useRef(baseline);
  baselineRef.current = baseline;

  const currentBlockRef = useRef<Block | null>(currentBlock);
  currentBlockRef.current = currentBlock;

  /**
   * A write has been accepted but its block prop has not arrived yet.
   *
   * The page wraps the block's HTML in the shell it persists, so the prop that
   * comes back is not byte-identical to the draft that was sent. Treating that
   * as unsaved copy would make "Keep editing" greet every successful save with
   * "Unsaved changes" for work that was just written.
   */
  const pendingApplyRef = useRef(false);

  /** The exact draft a write was accepted for; see `pendingApplyRef`. */
  const appliedDraftSignatureRef = useRef<string | null>(null);

  /**
   * One snapshot string covers both halves of the draft, so the shared history
   * hook records an undo step whether the author changed a colour or a word.
   */
  const composerSnapshot = useMemo(
    () => JSON.stringify({ styles, block: currentBlock } satisfies ComposerSnapshot),
    [styles, currentBlock]
  );
  const restoreSnapshot = useCallback((snapshot: string) => {
    try {
      const parsed = JSON.parse(snapshot) as Partial<ComposerSnapshot>;
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !parsed.styles ||
        !parsed.block ||
        typeof parsed.block !== 'object' ||
        typeof (parsed.block as { id?: unknown }).id !== 'string'
      ) {
        return false;
      }
      setStyles(parsed.styles);
      setCurrentBlock(parsed.block);
      return true;
    } catch {
      // A malformed snapshot is ignored; the draft on screen stays intact.
      return false;
    }
  }, []);
  const {
    canUndo,
    canRedo,
    noteEdit,
    undo: undoHistory,
    redo: redoHistory,
    applyWithHistory,
    reset: resetHistory,
  } = useEditorHistory({
    snapshot: composerSnapshot,
    restoreSnapshot,
    recordOnlyNoted: true,
  });

  /**
   * The studios write through `updateStyles`; prop-driven sync, undo/redo and
   * the block reset write through `setStyles` directly. In `recordOnlyNoted`
   * mode only calls preceded by `noteEdit` enter the stack, so those
   * programmatic writes can never become an undo step.
   */
  const updateStyles = useCallback<Dispatch<SetStateAction<VisualComposerStyles>>>(
    (value) => {
      noteEdit(null);
      setStyles(value);
    },
    [noteEdit]
  );

  /** The Content tab writes the block, and that edit belongs in the same history. */
  const updateCurrentBlock = useCallback(
    (next: Block, intent?: string | null) => {
      if (intent === undefined) noteEdit('type:composer-content');
      else if (intent === null) noteEdit(null);
      else noteEdit(`composer:${next.id}:${intent}`);
      setCurrentBlock(next);
    },
    [noteEdit]
  );

  /** Put one named group back where the page last agreed it was. */
  const revertChangedGroup = useCallback(
    (label: string) => {
      if (label === CONTENT_CHANGE_LABEL) {
        // The draft copy goes back to the block the page is holding. Through
        // `updateCurrentBlock`, so putting the copy back is itself undoable.
        if (block) updateCurrentBlock(block, null);
        return;
      }
      const keys = VC_STYLE_GROUPS.filter((group) => group.label === label).map(
        (group) => group.key
      );
      if (keys.length === 0) return;
      // Through `updateStyles`, so the revert is itself undoable.
      updateStyles((prev) => revertKeys(prev, baseline, keys));
    },
    [baseline, block, updateCurrentBlock, updateStyles]
  );

  /**
   * The block whose markup was last read into the panel, and that markup.
   *
   * The signature is what distinguishes a genuine page-side change from the
   * parent handing over the same block in a new object. Without it, every
   * re-render would look like an edit and the draft would be rebuilt for no
   * reason.
   */
  const lastSyncedBlockRef = useRef<{ id: string; signature: string } | null>(null);

  /**
   * Designs this panel has written, keyed by block id.
   *
   * A ref rather than state: remembering a design is not a render, and memory
   * must not live in a module-level map. This one dies with the overlay, so it
   * cannot outlive the page whose markup it describes.
   */
  const styleMemoryRef = useRef(new Map<string, ComposerStyleMemory>());

  // Sync block state when props change.
  //
  // A new block is a new editing session: it starts from the markup, so one
  // element's classes, anchor or badge cannot leak onto another. A refreshed
  // prop for the block already on screen is different. The page can re-render
  // it for reasons that have nothing to do with this panel (an autosave, an
  // inline edit, a revision), and anything the operator has changed here and
  // not applied is newer than that refresh — so the panel keeps it. Only a
  // completely pristine draft follows the page. Rebuilding the design on every
  // refresh used to mark those unapplied edits clean, which is exactly the
  // state in which Escape throws them away without asking.
  useEffect(() => {
    if (!block) {
      lastSyncedBlockRef.current = null;
      setCurrentBlock(null);
      return;
    }

    const signature = JSON.stringify(block);
    const previous = lastSyncedBlockRef.current;
    const isNewBlock = previous?.id !== block.id;
    lastSyncedBlockRef.current = { id: block.id, signature };

    if (isNewBlock) {
      pendingApplyRef.current = false;
      setCurrentBlock(block);
      const next = readComposerStylesFromBlock(block, styleMemoryRef.current.get(block.id));
      setBaseline(next);
      setStyles(next);
      return;
    }

    // Same block, same markup: nothing to adopt, nothing to rebuild.
    if (previous.signature === signature) return;

    // This refresh is the page acknowledging the draft just applied — unless
    // the operator typed again in the meantime, in which case their newer copy
    // is not replaced by the page's older one.
    if (pendingApplyRef.current) {
      pendingApplyRef.current = false;
      if (JSON.stringify(currentBlockRef.current) === appliedDraftSignatureRef.current) {
        setCurrentBlock(block);
      }
      appliedDraftSignatureRef.current = null;
      return;
    }

    const contentPristine =
      !currentBlockRef.current || JSON.stringify(currentBlockRef.current) === previous.signature;
    const designPristine =
      JSON.stringify(stylesRef.current) === JSON.stringify(baselineRef.current);

    if (contentPristine && designPristine) {
      setCurrentBlock(block);
      // A pristine draft follows the page — and the page's wrapper now carries
      // the classes this panel wrote, so the memory is what keeps the controls
      // describing the design they describe.
      const next = readComposerStylesFromBlock(block, styleMemoryRef.current.get(block.id));
      setBaseline(next);
      setStyles(next);
      return;
    }

    if (contentPristine) setCurrentBlock(block);
  }, [block]);

  // A new panel session or a different block starts with a clean history.
  const sessionKey = `${open ? 'open' : 'closed'}:${block?.id ?? 'none'}`;
  useEffect(() => {
    resetHistory();
    // A pending adoption belongs to the session that saved.
    pendingApplyRef.current = false;
    appliedDraftSignatureRef.current = null;
  }, [sessionKey, resetHistory]);

  const serverSnapshot = useMemo(() => {
    if (!block) return '';
    return JSON.stringify({
      styles: readComposerStylesFromBlock(block, styleMemoryRef.current.get(block.id)),
      block,
    } satisfies ComposerSnapshot);
  }, [block]);
  const {
    recovered,
    accept: acceptRecovery,
    discard: discardRecovery,
    clear: clearRecoveryDraft,
  } = useDraftRecovery({
    contentId: recoveryScope,
    enabled: Boolean(recoveryScope) && open && Boolean(block),
    serverSnapshot,
    snapshot: composerSnapshot,
    dirty,
    applySnapshot: applyWithHistory,
  });

  const undo = useCallback(() => {
    if (!canUndo) return;
    undoHistory();
    toast.success('Change undone');
  }, [canUndo, undoHistory]);

  const redo = useCallback(() => {
    if (!canRedo) return;
    redoHistory();
    toast.success('Change redone');
  }, [canRedo, redoHistory]);

  /**
   * Discard means discard: the panel is put back to the state the page last
   * agreed to before it moves on, the undo stack is cleared and the local
   * recovery copy is removed so a reopen cannot offer it again.
   */
  const discardDraft = useCallback(() => {
    resetHistory();
    clearRecoveryDraft();
    setStyles(baseline);
    setCurrentBlock(block);
  }, [baseline, block, clearRecoveryDraft, resetHistory]);

  const adoptAppliedDraft = useCallback(
    (written: Block, memory: ComposerStyleMemory, targetIds: readonly string[]) => {
      if (written.id) styleMemoryRef.current.set(written.id, memory);
      for (const id of targetIds) {
        if (id) styleMemoryRef.current.set(id, memory);
      }

      // The page now holds these styles, so the panel is clean again — which is
      // what makes "Keep editing" a safe way to iterate. The block prop that
      // carries the page's wrapped HTML is adopted when it lands.
      setBaseline(styles);
      // Pin the draft that was sent, so a prop refresh can be recognised as the
      // page's acknowledgement of this write rather than as a new edit.
      setCurrentBlock(written);
      appliedDraftSignatureRef.current = JSON.stringify(written);
      pendingApplyRef.current = true;
      clearRecoveryDraft();
    },
    [clearRecoveryDraft, styles]
  );

  return {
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
    undo,
    redo,
    canUndo,
    canRedo,
    discardDraft,
    recovered,
    acceptRecovery,
    discardRecovery,
    clearRecoveryDraft,
    adoptAppliedDraft,
  };
}
