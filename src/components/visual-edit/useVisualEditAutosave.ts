'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { Block } from '@/lib/blocks';
import type { VisualContentRow } from '@/types/unified';
import type { ImageEditSession, InlineEditSession } from './visual-edit-types';

/** A quiet period after the last document change before autosave writes. */
export const VISUAL_EDIT_AUTOSAVE_DELAY_MS = 2500;

export interface VisualEditAutosaveOptions {
  enabled: boolean;
  isAdmin: boolean;
  contentRow: VisualContentRow | null;
  dirty: boolean;
  savingBackend: boolean;
  inlineSession: InlineEditSession | null;
  imageSession: ImageEditSession | null;
  documentLoadState: 'idle' | 'loading' | 'ready' | 'degraded';
  /** The serialized document the dirty flag was derived from. */
  body: string;
  /** The document scope that owns a failed snapshot. */
  draftScope: string;
  handlePersistBlocks: (blocks: Block[], successMessage?: string) => Promise<{ success: boolean }>;
  blocksRef: { current: Block[] };
  inlineSessionRef: { current: InlineEditSession | null };
  imageSessionRef: { current: ImageEditSession | null };
}

export interface VisualEditAutosaveApi {
  autosaveFailure: { scope: string; snapshot: string } | null;
  setAutosaveFailure: (failure: { scope: string; snapshot: string } | null) => void;
  autosavePaused: boolean;
}

/**
 * The overlay's autosave lifecycle.
 *
 * It never changes publish state, never creates a page from nothing, and stops
 * after a failure. The failed snapshot is remembered so the same unchanged
 * document is not retried; the next edit changes the body and clears the pause
 * naturally. A session that opens after the timer is armed owns the text on
 * screen, so the write stops and lets that session commit.
 */
export function useVisualEditAutosave({
  enabled,
  isAdmin,
  contentRow,
  dirty,
  savingBackend,
  inlineSession,
  imageSession,
  documentLoadState,
  body,
  draftScope,
  handlePersistBlocks,
  blocksRef,
  inlineSessionRef,
  imageSessionRef,
}: VisualEditAutosaveOptions): VisualEditAutosaveApi {
  const [autosaveFailure, setAutosaveFailure] = useState<{
    scope: string;
    snapshot: string;
  } | null>(null);

  const autosavePaused = autosaveFailure?.scope === draftScope && autosaveFailure.snapshot === body;

  useEffect(() => {
    if (
      !enabled ||
      !isAdmin ||
      !contentRow ||
      !dirty ||
      savingBackend ||
      inlineSession ||
      imageSession ||
      documentLoadState !== 'ready'
    ) {
      return;
    }
    if (autosavePaused) return;
    const snapshot = body;
    const timer = window.setTimeout(() => {
      if (inlineSessionRef.current || imageSessionRef.current) return;
      void handlePersistBlocks(blocksRef.current, '')
        .then((result) => {
          if (!result.success) {
            setAutosaveFailure({ scope: draftScope, snapshot });
          }
        })
        .catch(() => {
          setAutosaveFailure({ scope: draftScope, snapshot });
          toast.error('Autosave failed — your changes are still on this page.');
        });
    }, VISUAL_EDIT_AUTOSAVE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [
    autosavePaused,
    body,
    blocksRef,
    contentRow,
    dirty,
    documentLoadState,
    draftScope,
    enabled,
    handlePersistBlocks,
    imageSession,
    imageSessionRef,
    inlineSession,
    inlineSessionRef,
    isAdmin,
    savingBackend,
  ]);

  return { autosaveFailure, setAutosaveFailure, autosavePaused };
}
