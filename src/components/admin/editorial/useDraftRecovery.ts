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
 */
/** The pause before the local copy is written, so a burst of typing is one write. */
export const EDITOR_DRAFT_WRITE_DELAY_MS = 400;

export function useDraftRecovery({
  contentId,
  serverSnapshot,
  snapshot,
  dirty,
  applySnapshot,
  writeDelayMs = EDITOR_DRAFT_WRITE_DELAY_MS,
}: {
  contentId?: number;
  /** The document the server sent at mount; not the live snapshot. */
  serverSnapshot: string;
  snapshot: string;
  dirty: boolean;
  applySnapshot: (snapshot: string) => void;
  writeDelayMs?: number;
}) {
  const [recovered, setRecovered] = useState<StoredDraft | null>(null);
  /**
   * Held in a ref so the one-time recovery check compares against the server's
   * original document without depending on a value that changes on every
   * keystroke. The question is "does this draft differ from the page I was
   * given", not "does it differ from what I have typed since".
   */
  const serverSnapshotAtMount = useRef(serverSnapshot);
  /**
   * The offer is pending until the author chooses. The write effect runs in
   * the same commit as the recovery check, before `recovered` has rendered, so
   * checking state alone would clear the stored copy immediately. The ref is
   * set by the check and cleared by accept/discard, which keeps the copy alive
   * while the banner is on screen — a reload before choosing must not lose it.
   */
  const offeredDraft = useRef<StoredDraft | null>(null);

  useEffect(() => {
    if (!contentId) return;
    // Offered on arrival only. Re-checking on every render would re-prompt for
    // a draft the author is already looking at.
    const draft = readDraft(contentId);
    if (isWorthRecovering(draft, serverSnapshotAtMount.current)) {
      offeredDraft.current = draft;
      setRecovered(draft);
    }
  }, [contentId]);

  useEffect(() => {
    if (!contentId || offeredDraft.current) return;
    if (!dirty) {
      clearDraft(contentId);
      return;
    }
    const timer = setTimeout(() => writeDraft(contentId, snapshot), writeDelayMs);
    return () => clearTimeout(timer);
  }, [contentId, dirty, snapshot, writeDelayMs]);

  const accept = useCallback(() => {
    if (!recovered) return;
    offeredDraft.current = null;
    applySnapshot(recovered.snapshot);
    setRecovered(null);
  }, [applySnapshot, recovered]);

  const discard = useCallback(() => {
    offeredDraft.current = null;
    setRecovered(null);
    if (contentId) clearDraft(contentId);
  }, [contentId]);

  return { recovered, accept, discard };
}
