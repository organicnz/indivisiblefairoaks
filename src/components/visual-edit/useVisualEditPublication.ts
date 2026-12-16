'use client';

import type { Dispatch, SetStateAction } from 'react';
import { toast } from 'sonner';
import { setContentStatus } from '@/lib/actions/content';
import type { Block } from '@/lib/blocks';
import type { LinkOverrideOptions } from '@/lib/content-links';
import type { VisualContentRow } from '@/types/unified';
import { visualEditRowAfterWrite } from './visual-edit-row-adoption';
import { visualEditSessionBlocker } from './visual-edit-session-guard';
import type { ImageEditSession, InlineEditSession } from './visual-edit-types';

export interface VisualEditPublicationOptions {
  contentRow: VisualContentRow | null;
  refuseDocumentMutation: () => boolean;
  inlineSessionRef: { current: InlineEditSession | null };
  imageSessionRef: { current: ImageEditSession | null };
  isComposerOpen: () => boolean;
  dirtyRef: { current: boolean };
  blocksRef: { current: Block[] };
  handlePersistBlocks: (
    blocks: Block[],
    successMessage?: string,
    toastOptions?: { action?: { label: string; onClick: () => void } },
    statusOverride?: 'publish' | 'draft',
    options?: LinkOverrideOptions
  ) => Promise<{ success: boolean }>;
  setSavingBackend: (saving: boolean) => void;
  setContentRow: Dispatch<SetStateAction<VisualContentRow | null>>;
  setPageStatus: (status: 'publish' | 'draft') => void;
  router: { refresh: () => void };
}

/**
 * Toggle publish/draft for the active document.
 *
 * A status-only write leaves unsaved body edits out of the row, while the
 * refresh that follows replaces the rendered body with the server's older one.
 * Publish the whole document in that case, exactly as the content editor does,
 * so the status and the copy the operator is looking at land together. The
 * narrow write is still right for a clean page: it avoids minting a revision
 * for a status change.
 */
export function useVisualEditPublication({
  contentRow,
  refuseDocumentMutation,
  inlineSessionRef,
  imageSessionRef,
  isComposerOpen,
  dirtyRef,
  blocksRef,
  handlePersistBlocks,
  setSavingBackend,
  setContentRow,
  setPageStatus,
  router,
}: VisualEditPublicationOptions) {
  return async (options?: LinkOverrideOptions) => {
    if (!contentRow) return;
    if (refuseDocumentMutation()) return;
    const blocked = visualEditSessionBlocker(
      {
        inlineEditOpen: Boolean(inlineSessionRef.current),
        imageEditOpen: Boolean(imageSessionRef.current),
        composerOpen: isComposerOpen(),
      },
      'changing publication status'
    );
    if (blocked) {
      toast.info(blocked);
      return;
    }
    const nextStatus = contentRow.status === 'publish' ? 'draft' : 'publish';
    if (dirtyRef.current) {
      // One call shape: the override travels as an optional argument, and an
      // absent one means the write is checked.
      await handlePersistBlocks(
        blocksRef.current,
        `Page marked as ${nextStatus}`,
        undefined,
        nextStatus,
        options
      );
      return;
    }
    setSavingBackend(true);
    try {
      const res = await setContentStatus(contentRow.id, nextStatus, options);
      if (res.success) {
        toast.success(`Page marked as ${nextStatus}`);
        setContentRow((prev) =>
          prev
            ? visualEditRowAfterWrite(
                prev,
                {
                  status: nextStatus,
                  // The status write moved the row's version. Adopt it here or the
                  // next block save sends the pre-toggle timestamp and is refused
                  // as a conflict with this editor's own write.
                  updatedAt: res.data?.updatedAt,
                  publishedAt: res.data?.publishedAt,
                },
                { now: () => new Date().toISOString(), publishFallback: true }
              )
            : null
        );
        setPageStatus(nextStatus);
        router.refresh();
      } else {
        toast.error(res.error || 'Failed to update publication status');
      }
    } catch {
      toast.error('Failed to update publication status');
    } finally {
      setSavingBackend(false);
    }
  };
}
