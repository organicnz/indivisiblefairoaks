'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clearDraft,
  isWorthRecovering,
  readDraft,
  type StoredDraft,
  writeDraft,
} from '@/lib/draft-recovery';

/**
 * The local copy of a document, and the decision to offer it back.
 *
 * Autosave leaves a 2.5s window where the document exists only in this tab. A
 * crash inside that window loses it, and `content_revisions` cannot help because
 * it records persisted states. The copy is written as the author types and
 * offered on return.
 *
 * It is never applied automatically. A recovered draft is a claim — the author
 * decides, and the alternative is a local copy silently reverting a colleague's
 * newer edit.
 *
 * The scope is an opaque key (`number | string`): a content row id, a bulletin
 * slug, or an editor-specific scope such as the composer's page + block pair.
 * A scope that is off screen is inactive — it neither reads, writes nor clears
 * its stored copy, so closing a dialog cannot discard the copy a reload needs.
 */
/** The pause before the local copy is written, so a burst of typing is one write. */
export const EDITOR_DRAFT_WRITE_DELAY_MS = 400;

const hasScopeKey = (scope: number | string | undefined): scope is number | string =>
  scope !== undefined && scope !== null && scope !== '';

export function useDraftRecovery({
  contentId,
  enabled = true,
  serverSnapshot,
  snapshot,
  dirty,
  applySnapshot,
  writeDelayMs = EDITOR_DRAFT_WRITE_DELAY_MS,
}: {
  /** Local scope key: a row id, bulletin slug, or composed editor scope. */
  contentId?: number | string;
  /** Whether this scope is active on screen. Inactive scopes never read or write. */
  enabled?: boolean;
  /** The document the server sent at mount; not the live snapshot. */
  serverSnapshot: string;
  snapshot: string;
  dirty: boolean;
  /** Apply the recovered snapshot; false when the snapshot is rejected. */
  applySnapshot: (snapshot: string) => boolean;
  writeDelayMs?: number;
}) {
  const [recovered, setRecovered] = useState<StoredDraft | null>(null);
  /**
   * Held in a ref so the recovery check compares against the server's original
   * document without depending on a value that changes on every keystroke. The
   * question is "does this draft differ from the page I was given", not "does
   * it differ from what I have typed since".
   */
  const serverSnapshotRef = useRef(serverSnapshot);
  serverSnapshotRef.current = serverSnapshot;
  /**
   * The offer is pending until the author chooses. The write effect runs in
   * the same commit as the recovery check, before `recovered` has rendered, so
   * checking state alone would clear the stored copy immediately. The ref is
   * set by the check and cleared by accept/discard, which keeps the copy alive
   * while the banner is on screen — a reload before choosing must not lose it.
   */
  const offeredDraft = useRef<StoredDraft | null>(null);
  /** Pending write effect timer, so an explicit clear/save can cancel it. */
  const writeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The scope the current offer belongs to, so a new document starts clean. */
  const scopeRef = useRef<number | string | undefined>(contentId);
  const clearWriteTimer = useCallback(() => {
    if (writeTimer.current) {
      clearTimeout(writeTimer.current);
      writeTimer.current = null;
    }
  }, []);

  useEffect(() => {
    if (!hasScopeKey(contentId) || !enabled) return;
    if (scopeRef.current !== contentId) {
      scopeRef.current = contentId;
      offeredDraft.current = null;
    }
    // Offered on arrival (and on reopen). Re-checking on every render would
    // re-prompt for a draft the author is already looking at.
    const draft = readDraft(contentId);
    if (isWorthRecovering(draft, serverSnapshotRef.current)) {
      offeredDraft.current = draft;
      setRecovered(draft);
    } else {
      offeredDraft.current = null;
      setRecovered(null);
    }
  }, [contentId, enabled]);

  useEffect(() => {
    if (!hasScopeKey(contentId) || !enabled) return;
    if (offeredDraft.current) return;
    if (!dirty) {
      clearDraft(contentId);
      return;
    }
    const timer = setTimeout(() => {
      writeTimer.current = null;
      writeDraft(contentId, snapshot);
    }, writeDelayMs);
    writeTimer.current = timer;
    return () => {
      clearTimeout(timer);
      if (writeTimer.current === timer) writeTimer.current = null;
    };
  }, [contentId, dirty, enabled, snapshot, writeDelayMs]);

  const accept = useCallback(() => {
    if (!enabled || !hasScopeKey(contentId) || !recovered) return;
    // Keep the offer and stored copy if the snapshot is malformed or refused;
    // only a source that actually applied it retires the banner.
    if (applySnapshot(recovered.snapshot) === false) return;
    offeredDraft.current = null;
    clearWriteTimer();
    setRecovered(null);
  }, [applySnapshot, clearWriteTimer, contentId, enabled, recovered]);

  const discard = useCallback(() => {
    if (!enabled || !hasScopeKey(contentId)) return;
    clearWriteTimer();
    offeredDraft.current = null;
    setRecovered(null);
    clearDraft(contentId);
  }, [clearWriteTimer, contentId, enabled]);

  /** Drop the stored copy after a save or an explicit discard. */
  const clear = useCallback(() => {
    if (!enabled || !hasScopeKey(contentId)) return;
    clearWriteTimer();
    offeredDraft.current = null;
    setRecovered(null);
    clearDraft(contentId);
  }, [clearWriteTimer, contentId, enabled]);

  return {
    recovered: enabled && hasScopeKey(contentId) ? recovered : null,
    accept,
    discard,
    clear,
  };
}
