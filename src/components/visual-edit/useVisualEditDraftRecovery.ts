'use client';

import { useEffect } from 'react';
import { type Block, parseHtml } from '@/lib/blocks';
import { clearDraft, isWorthRecovering, readDraft, writeDraft } from '@/lib/draft-recovery';

export interface VisualEditDraftRecoveryScope {
  enabled: boolean;
  isAdmin: boolean;
  dirty: boolean;
  ready: boolean;
  draftScope: string;
  body: string;
  savedBody: string;
  hasRow: boolean;
  activeRegionId: string | null;
  setRecoveredDraft: (blocks: Block[] | null) => void;
}

/**
 * Local draft cache and recovered-draft offer.
 *
 * The page is edited in place, so a closed tab between two edits has no
 * revision to recover from. The cache never restores silently and never
 * overwrites work already done in this session.
 */
export function useVisualEditDraftRecovery(scope: VisualEditDraftRecoveryScope) {
  const {
    enabled,
    isAdmin,
    dirty,
    ready,
    draftScope,
    body,
    savedBody,
    hasRow,
    activeRegionId,
    setRecoveredDraft,
  } = scope;

  useEffect(() => {
    if (!enabled || !isAdmin || !dirty || !ready) return;
    const timer = window.setTimeout(() => writeDraft(draftScope, body), 400);
    return () => window.clearTimeout(timer);
  }, [body, dirty, draftScope, enabled, isAdmin, ready]);

  useEffect(() => {
    if (!enabled || !isAdmin || (!hasRow && !activeRegionId) || dirty || !ready) return;
    const draft = readDraft(draftScope);
    if (!draft) return;
    if (!isWorthRecovering(draft, savedBody)) {
      clearDraft(draftScope);
      return;
    }
    const parsed = parseHtml(draft.snapshot);
    if (parsed.length === 0) return;
    setRecoveredDraft(parsed);
  }, [
    activeRegionId,
    dirty,
    draftScope,
    enabled,
    hasRow,
    isAdmin,
    ready,
    savedBody,
    setRecoveredDraft,
  ]);
}
