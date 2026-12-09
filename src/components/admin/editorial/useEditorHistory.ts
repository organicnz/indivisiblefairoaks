'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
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
  /** Apply an external snapshot (draft recovery, restore) as one undo step. */
  applyWithHistory: (snapshot: string) => void;
}

export function useEditorHistory({
  snapshot,
  restoreSnapshot,
}: {
  snapshot: string;
  restoreSnapshot: (snapshot: string) => void;
}): EditorHistoryController {
  const [history, setHistory] = useState<History>(EMPTY_HISTORY);
  const previousSnapshot = useRef(snapshot);
  const coalesceKey = useRef<string | null>(null);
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
    if (appliedByUs.current) {
      appliedByUs.current = false;
      previousSnapshot.current = snapshot;
      return;
    }
    if (previous === snapshot) return;
    const key = coalesceKey.current;
    previousSnapshot.current = snapshot;
    coalesceKey.current = null;
    setHistory((current) => record(current, previous, snapshot, key));
  }, [snapshot]);

  const noteEdit = useCallback((key: string | null) => {
    coalesceKey.current = key;
  }, []);

  /**
   * Both directions read the stack directly rather than through a functional
   * update, because restoring the document is a state update of its own and a
   * functional updater is not a place to put one — React may run it twice, and
   * the second run would apply the snapshot to a document already restored.
   */
  const undo = useCallback(() => {
    const result = undoHistory(history, snapshot);
    if (!result) return;
    appliedByUs.current = true;
    previousSnapshot.current = result.restore;
    restoreSnapshot(result.restore);
    setHistory(result.history);
  }, [history, restoreSnapshot, snapshot]);

  const redo = useCallback(() => {
    const result = redoHistory(history, snapshot);
    if (!result) return;
    appliedByUs.current = true;
    previousSnapshot.current = result.restore;
    restoreSnapshot(result.restore);
    setHistory(result.history);
  }, [history, restoreSnapshot, snapshot]);

  const applyWithHistory = useCallback(
    (nextSnapshot: string) => {
      appliedByUs.current = true;
      previousSnapshot.current = nextSnapshot;
      // Record the state on screen before the replacement, so accepting a
      // recovered draft by mistake is one undo step rather than an irreversible
      // jump.
      setHistory((current) => record(current, snapshot, nextSnapshot, null));
      restoreSnapshot(nextSnapshot);
    },
    [restoreSnapshot, snapshot]
  );

  return {
    history,
    canUndo: historyCanUndo(history),
    canRedo: historyCanRedo(history),
    noteEdit,
    undo,
    redo,
    applyWithHistory,
  };
}
