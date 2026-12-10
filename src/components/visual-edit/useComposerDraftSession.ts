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
import type { Block } from '@/lib/blocks';
import type { VisualComposerStyles } from '@/types/unified';
import { DEFAULT_VC_STYLES } from './composer';
import {
  type ComposerSnapshot,
  type ComposerStyleMemory,
  readComposerStylesFromBlock,
  revertKeys,
} from './composer-style-model';

/** How many style snapshots the composer keeps for undo. */
const VC_HISTORY_LIMIT = 50;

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
  updateCurrentBlock: (next: Block) => void;
  revertChangedGroup: (label: string) => void;
  undo: () => void;
  redo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  /** Put the draft back to the state the page last agreed to. */
  discardDraft: () => void;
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

  /** Session-only composer history: previous draft snapshots for undo/redo. */
  const [vcHistory, setVcHistory] = useState<{
    past: ComposerSnapshot[];
    future: ComposerSnapshot[];
  }>({ past: [], future: [] });

  const vcHistoryRef = useRef(vcHistory);
  vcHistoryRef.current = vcHistory;

  const stylesRef = useRef(styles);
  stylesRef.current = styles;

  const baselineRef = useRef(baseline);
  baselineRef.current = baseline;

  const currentBlockRef = useRef<Block | null>(currentBlock);
  currentBlockRef.current = currentBlock;

  /** The draft as it stood after the last recorded change. */
  const snapshotRef = useRef<ComposerSnapshot>({ styles, block: currentBlock });

  /** When the last content edit landed, so a typing burst is one undo step. */
  const lastContentEditAtRef = useRef(0);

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
   * Marks a `setStyles` call as a user edit worth recording.
   *
   * The studios write through `updateStyles`; prop-driven sync, undo/redo and
   * the block reset write through `setStyles` directly, so they never enter the
   * history stack. Recording them would make the initial sync of a block
   * undoable and, worse, make the undo itself a new change — which is how redo
   * ends up empty after one undo.
   */
  const userEditRef = useRef(false);
  const updateStyles = useCallback<Dispatch<SetStateAction<VisualComposerStyles>>>((value) => {
    userEditRef.current = true;
    setStyles(value);
  }, []);

  /** The Content tab writes the block, and that edit belongs in the same history. */
  const updateCurrentBlock = useCallback((next: Block) => {
    userEditRef.current = true;
    setCurrentBlock(next);
  }, []);

  /** Put one named group back where the page last agreed it was. */
  const revertChangedGroup = useCallback(
    (label: string) => {
      if (label === CONTENT_CHANGE_LABEL) {
        // The draft copy goes back to the block the page is holding. Through
        // `updateCurrentBlock`, so putting the copy back is itself undoable.
        if (block) updateCurrentBlock(block);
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

  // ── Composer session history ─────────────────────────────────────────────
  // Records user changes so the admin can undo/redo within this session. Both
  // halves of the draft are recorded: typed copy reaches the page on the same
  // Save click as a colour, so an Undo that only walked back design would be
  // half an undo. Consecutive typing is coalesced into one step (the textarea
  // owns per-keystroke undo while it has focus). The future stack clears on
  // every new change — classic undo semantics.
  useEffect(() => {
    const previous = snapshotRef.current;
    const stylesChanged = previous.styles !== styles;
    const blockChanged = previous.block !== currentBlock;
    if (!stylesChanged && !blockChanged) return;

    const nextSnapshot: ComposerSnapshot = { styles, block: currentBlock };
    const isUserEdit = userEditRef.current;
    userEditRef.current = false;
    snapshotRef.current = nextSnapshot;
    if (!isUserEdit) return;

    /*
     * A burst of typing is one decision, not forty. The step already on the
     * stack holds the draft from before the burst, which is what an undo should
     * restore; pushing each keystroke would make the first Undo revert a space.
     */
    const contentOnly = !stylesChanged && blockChanged;
    const now = Date.now();
    const coalesce = contentOnly && now - lastContentEditAtRef.current < 700;
    lastContentEditAtRef.current = contentOnly ? now : 0;
    if (coalesce) return;

    setVcHistory((prev) => ({
      past: [...prev.past, previous].slice(-VC_HISTORY_LIMIT),
      future: [],
    }));
  }, [styles, currentBlock]);

  // A new panel session or a different block starts with a clean history. The
  // snapshot is pinned to what is on screen so the sync effect's programmatic
  // update is not recorded as the first undoable change.
  const sessionKey = `${open ? 'open' : 'closed'}:${block?.id ?? 'none'}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: sessionKey is the trigger; the effect deliberately reads only refs.
  useEffect(() => {
    setVcHistory({ past: [], future: [] });
    snapshotRef.current = { styles: stylesRef.current, block: currentBlockRef.current };
    userEditRef.current = false;
    lastContentEditAtRef.current = 0;
    // A pending adoption belongs to the session that saved.
    pendingApplyRef.current = false;
    appliedDraftSignatureRef.current = null;
  }, [sessionKey]);

  const undo = useCallback(() => {
    const { past, future } = vcHistoryRef.current;
    if (past.length === 0) return;
    const target = past[past.length - 1];
    const current: ComposerSnapshot = { styles: stylesRef.current, block: currentBlockRef.current };
    // Pinning the snapshot means the history effect sees no change to record,
    // so an undo does not wipe the redo stack it is building.
    snapshotRef.current = target;
    userEditRef.current = false;
    lastContentEditAtRef.current = 0;
    setVcHistory({
      past: past.slice(0, -1),
      future: [current, ...future].slice(0, VC_HISTORY_LIMIT),
    });
    setStyles(target.styles);
    setCurrentBlock(target.block);
    toast.success('Change undone');
  }, []);

  const redo = useCallback(() => {
    const { past, future } = vcHistoryRef.current;
    if (future.length === 0) return;
    const target = future[0];
    const current: ComposerSnapshot = { styles: stylesRef.current, block: currentBlockRef.current };
    snapshotRef.current = target;
    userEditRef.current = false;
    lastContentEditAtRef.current = 0;
    setVcHistory({
      past: [...past, current].slice(-VC_HISTORY_LIMIT),
      future: future.slice(1),
    });
    setStyles(target.styles);
    setCurrentBlock(target.block);
    toast.success('Change redone');
  }, []);

  /**
   * Discard means discard: the panel is put back to the state the page last
   * agreed to before it moves on. Otherwise reopening the same block would show
   * the edits the prompt just promised to throw away, and the next Save would
   * quietly write them.
   */
  const discardDraft = useCallback(() => {
    snapshotRef.current = { styles: baseline, block };
    userEditRef.current = false;
    lastContentEditAtRef.current = 0;
    setStyles(baseline);
    setCurrentBlock(block);
  }, [baseline, block]);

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
    },
    [styles]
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
    canUndo: vcHistory.past.length > 0,
    canRedo: vcHistory.future.length > 0,
    discardDraft,
    adoptAppliedDraft,
  };
}
