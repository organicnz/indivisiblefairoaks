'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { announceEditorHistoryPrepare } from '@/components/editor/editor-events';
import {
  EMPTY_HISTORY,
  type History,
  canRedo as historyCanRedo,
  canUndo as historyCanUndo,
  record,
  redo as redoHistory,
  undo as undoHistory,
} from '@/lib/editor-history';

/**
 * Snapshot undo/redo for a document surface.
 *
 * The pure stack logic lives in `src/lib/editor-history.ts`; this hook owns the
 * React wiring. It reads the previous snapshot from a ref because the change
 * has already been rendered by the time an effect can observe it, and only the
 * handler that caused the change knows the coalescing intent.
 */
export interface EditorHistoryController {
  history: History;
  canUndo: boolean;
  canRedo: boolean;
  /** Note the intent of an edit before it is committed. */
  noteEdit: (key: string | null) => void;
  undo: () => void;
  redo: () => void;
  /**
   * Apply an external snapshot (draft recovery, restore) as one undo step.
   * Returns false when the surface refused the snapshot as malformed.
   */
  applyWithHistory: (snapshot: string) => boolean;
  /** Start a fresh history for a new editing session or document. */
  reset: () => void;
}

export function useEditorHistory({
  snapshot,
  restoreSnapshot,
  recordOnlyNoted = false,
}: {
  snapshot: string;
  /** Replace the displayed document; false when the snapshot was rejected. */
  restoreSnapshot: (snapshot: string) => boolean;
  /**
   * When true, only changes preceded by `noteEdit` enter the stack. Surfaces
   * whose state also changes programmatically (a reopened session, a parent
   * prop sync) use this so a sync is never recorded as an author edit.
   */
  recordOnlyNoted?: boolean;
}): EditorHistoryController {
  const [history, setHistory] = useState<History>(EMPTY_HISTORY);
  const previousSnapshot = useRef(snapshot);
  const currentSnapshot = useRef(snapshot);
  currentSnapshot.current = snapshot;
  /** An explicit intent for the next rendered snapshot change. */
  const pendingEdit = useRef<{ key: string | null } | null>(null);
  /**
   * Set when the change came from undo, redo or an explicit recovery. Without
   * it, a snapshot that does not round-trip to the identical string (a draft
   * written by an older version, say) is recorded as a fresh edit and the
   * author gets two steps to undo where they expect one.
   */
  const appliedByUs = useRef(false);

  useEffect(() => {
    // Both refs are read into locals first, and the ref is advanced before the
    // state update. A functional updater runs during the re-render, by which
    // time this effect has already overwritten the refs; reading them inside
    // the updater would compare the new snapshot with itself and record
    // nothing.
    const previous = previousSnapshot.current;
    const pending = pendingEdit.current;
    pendingEdit.current = null;
    if (appliedByUs.current) {
      appliedByUs.current = false;
      previousSnapshot.current = snapshot;
      return;
    }
    if (previous === snapshot) return;
    previousSnapshot.current = snapshot;
    if (recordOnlyNoted && pending === null) return;
    const key = pending?.key ?? null;
    setHistory((current) => record(current, previous, snapshot, key));
  }, [snapshot, recordOnlyNoted]);

  const noteEdit = useCallback((key: string | null) => {
    pendingEdit.current = { key };
  }, []);

  /**
   * Both directions read the stack directly rather than through a functional
   * update, because restoring the document is a state update of its own and a
   * functional updater is not a place to put one — React may run it twice, and
   * the second run would apply the snapshot to a document already restored.
   */
  const undo = useCallback(() => {
    // A surface with debounced DOM edits can consume this undo to cancel its
    // own pending edit; the committed history stack must stay untouched then.
    if (!announceEditorHistoryPrepare('undo')) return;
    const result = undoHistory(history, snapshot);
    if (!result) return;
    if (restoreSnapshot(result.restore) === false) return;
    if (result.restore !== snapshot) {
      appliedByUs.current = true;
      previousSnapshot.current = result.restore;
    }
    setHistory(result.history);
  }, [history, restoreSnapshot, snapshot]);

  const redo = useCallback(() => {
    const result = redoHistory(history, snapshot);
    if (!result) return;
    if (restoreSnapshot(result.restore) === false) return;
    // A replacement applied: drop any debounced block edit before its timer
    // can write the pre-redo document over the restored snapshot.
    announceEditorHistoryPrepare('restore');
    if (result.restore !== snapshot) {
      appliedByUs.current = true;
      previousSnapshot.current = result.restore;
    }
    setHistory(result.history);
  }, [history, restoreSnapshot, snapshot]);

  const applyWithHistory = useCallback(
    (nextSnapshot: string) => {
      if (restoreSnapshot(nextSnapshot) === false) return false;
      // The replacement is real now; cancel pending debounced edits and clear
      // any leftover programmatic intent before recording the step.
      announceEditorHistoryPrepare('restore');
      if (nextSnapshot !== snapshot) {
        appliedByUs.current = true;
        previousSnapshot.current = nextSnapshot;
        // Record the state on screen before the replacement, so accepting a
        // recovered draft by mistake is one undo step rather than an
        // irreversible jump.
        setHistory((current) => record(current, snapshot, nextSnapshot, null));
      }
      return true;
    },
    [restoreSnapshot, snapshot]
  );

  /**
   * Drop both directions and treat what is on screen now as the start of the
   * session. A following programmatic snapshot sync is ignored when the hook
   * is in `recordOnlyNoted` mode.
   */
  const reset = useCallback(() => {
    pendingEdit.current = null;
    appliedByUs.current = false;
    previousSnapshot.current = currentSnapshot.current;
    setHistory(EMPTY_HISTORY);
  }, []);

  return {
    history,
    canUndo: historyCanUndo(history),
    canRedo: historyCanRedo(history),
    noteEdit,
    undo,
    redo,
    applyWithHistory,
    reset,
  };
}
