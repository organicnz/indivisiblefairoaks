'use client';

import { type Dispatch, type SetStateAction, useCallback } from 'react';
import { toast } from 'sonner';
import type { ActionResult, ContentInput } from '@/lib/actions/content';
import { type Block, serializeBlocks } from '@/lib/blocks';
import { describeOversizedBody } from '@/lib/content';
import { isStaleConflict } from '@/lib/visual-edit/conflict';
import type { VisualContentRow } from '@/types/unified';

/** The document fields a page save reads. Never the editor's live blocks. */
export interface VisualEditPersistDocument {
  row: VisualContentRow | null;
  slug: string | null;
  pathname: string;
  regionId: string | null;
  regionLabel: string | null;
  title: string;
  featuredImage: string;
  targetLabel: string | null;
}

/** The gates that must refuse before any write is attempted. */
export interface VisualEditPersistGuards {
  refusal: () => string | null;
  inlineEditOpen: () => boolean;
}

export interface VisualEditPersistLifecycle {
  documentEpoch: () => number;
  save: (payload: ContentInput) => Promise<ActionResult<SavedContent>>;
  setSaving: (saving: boolean) => void;
}

/** State adoption after the server acknowledges a write. */
export interface VisualEditPersistEffects {
  setContentRow: Dispatch<SetStateAction<VisualContentRow | null>>;
  setPageStatus: (status: 'publish' | 'draft') => void;
  setSavedBody: (body: string) => void;
  setRecoveredDraft: Dispatch<SetStateAction<Block[] | null>>;
  setAutosaveFailure: (failure: { scope: string; snapshot: string } | null) => void;
  clearDraft: (scope: string) => void;
  refresh: () => void;
}

export interface SavedContent {
  id: number;
  updatedAt: string | null;
  publishedAt: string | null;
}

export interface VisualEditPersistScope {
  document: VisualEditPersistDocument;
  guards: VisualEditPersistGuards;
  lifecycle: VisualEditPersistLifecycle;
  effects: VisualEditPersistEffects;
  draftScope: string;
}

export interface VisualEditPersistResult {
  success: boolean;
  error?: string;
  updatedAt?: string | null;
  stale?: boolean;
}

/**
 * Write the block model to the document's row.
 *
 * This owns the one page-level write path: refusal gates, oversize pre-check,
 * document identity defaults, stale-conflict handling and the saved-baseline
 * adoption. The caller owns React state; the hook receives the exact setters it
 * must use after a successful write.
 */
export function useVisualEditPersist(
  scope: VisualEditPersistScope
): (
  newBlocks: Block[],
  successMessage?: string,
  toastOptions?: { action?: { label: string; onClick: () => void } },
  statusOverride?: 'publish' | 'draft'
) => Promise<VisualEditPersistResult> {
  const { document: documentSource, guards, lifecycle, effects, draftScope } = scope;
  const {
    row: contentRow,
    slug: documentSlug,
    pathname,
    regionId: activeRegionId,
    regionLabel,
    title: pageTitle,
    featuredImage: pageFeaturedImage,
    targetLabel,
  } = documentSource;
  const activeRegion = regionLabel ? { label: regionLabel } : null;
  const target = targetLabel ? { label: targetLabel } : null;
  const { refusal: describeUnsaveableDocument, inlineEditOpen } = guards;
  const { save: saveContentWithEdgeApi, setSaving: setSavingBackend } = lifecycle;
  const documentEpochRef = {
    get current() {
      return lifecycle.documentEpoch();
    },
  };
  const {
    setContentRow,
    setPageStatus,
    setSavedBody,
    setRecoveredDraft,
    setAutosaveFailure,
    clearDraft,
    refresh: routerRefresh,
  } = effects;
  const router = { refresh: routerRefresh };

  return useCallback(
    async (
      newBlocks: Block[],
      successMessage = 'Page saved',
      toastOptions?: { action?: { label: string; onClick: () => void } },
      statusOverride?: 'publish' | 'draft'
    ): Promise<{
      success: boolean;
      error?: string;
      updatedAt?: string | null;
      stale?: boolean;
    }> => {
      /*
       * This is the one write path every page-level save reaches. Keep the
       * readiness check here as well as at the UI entry points: a future caller
       * must not be able to turn a fallback canvas into a server write just by
       * forgetting to disable a button.
       */
      const saveRefusal = describeUnsaveableDocument();
      if (saveRefusal) {
        toast.error(saveRefusal);
        return { success: false, error: saveRefusal };
      }
      /*
       * The block array does not contain an inline edit until that edit is
       * committed. Reaching this path with one open would write the body from
       * behind the text on screen; the inline commit clears its ref before it
       * calls through here, so this only catches the other callers.
       */
      if (inlineEditOpen()) {
        const message = 'Save or cancel the inline text edit before saving the page.';
        toast.info(message);
        return { success: false, error: message };
      }
      // An image session must be allowed through: its own save reaches here.
      setSavingBackend(true);
      const newBody = serializeBlocks(newBlocks);
      /*
       * The document this write belongs to. If the operator switches regions
       * before the request resolves, the response is still a successful write
       * to the old row — but it must not become the new region's title, body,
       * saved baseline, or draft.
       */
      const saveEpoch = documentEpochRef.current;

      try {
        // Client-side pre-check: catch an oversized body before it reaches the
        // server, so the operator gets an actionable message instead of an opaque
        // Zod rejection. The server-side MAX_BODY_BYTES check remains the boundary.
        const oversized = describeOversizedBody(newBody);
        if (oversized) {
          toast.error(oversized);
          return { success: false, error: oversized };
        }

        // The row already knows its slug; a region with no row yet falls back to
        // the region's own slug, never the page's, so a first save of a region
        // cannot land on the page document.
        let slug = contentRow?.slug || documentSlug;
        if (!slug) {
          if (pathname === '/' || pathname === '') slug = 'home';
          else
            slug = pathname
              .replace(/^\//, '')
              .replace(/[^a-z0-9-]/gi, '-')
              .toLowerCase();
        }

        const title =
          contentRow?.title ||
          (activeRegionId ? activeRegion?.label : null) ||
          pageTitle ||
          document.querySelector('h1')?.textContent?.trim() ||
          target?.label ||
          slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

        /*
         * A copy region exists to replace visible JSX. A draft row renders
         * nowhere, so the first composer save of a region must publish it or
         * the operator gets a success toast over an unchanged page. Whole-page
         * saves keep the draft/publish state already on the row.
         */
        const saveStatus: 'publish' | 'draft' =
          statusOverride ??
          (activeRegionId || contentRow?.status === 'publish' ? 'publish' : 'draft');
        const res = await saveContentWithEdgeApi({
          id: contentRow?.id,
          title,
          slug,
          excerpt: contentRow?.excerpt || null,
          type: (contentRow?.type as 'page' | 'post') || 'page',
          status: saveStatus,
          body: newBody,
          featuredImage: contentRow?.featured_image || pageFeaturedImage || null,
          publishedAt: contentRow?.published_at ?? undefined,
          expectedUpdatedAt: contentRow?.updated_at ?? undefined,
          metadata: contentRow?.metadata ?? {},
        });

        if (res.success) {
          if (documentEpochRef.current !== saveEpoch) {
            return { success: true, stale: true };
          }
          if (successMessage) {
            if (toastOptions) {
              toast.success(successMessage, toastOptions);
            } else {
              toast.success(successMessage);
            }
          }
          const saved = res.data;
          setContentRow((prev) => {
            if (prev) {
              return {
                ...prev,
                status: saveStatus,
                body: newBody,
                updated_at: saved?.updatedAt ?? prev.updated_at,
                published_at:
                  saved?.publishedAt ??
                  prev.published_at ??
                  (saveStatus === 'publish' ? new Date().toISOString() : null),
              };
            }
            // Never invent an id for a row the server did not identify: the next
            // save would then address whichever row happened to own that id.
            if (!saved) return prev;
            return {
              id: saved.id,
              title,
              slug,
              excerpt: null,
              type: 'page',
              status: saveStatus,
              body: newBody,
              featured_image: pageFeaturedImage || null,
              metadata: {},
              updated_at: saved.updatedAt,
              created_at: new Date().toISOString(),
              published_at:
                saved.publishedAt ?? (saveStatus === 'publish' ? new Date().toISOString() : null),
            };
          });
          /**
           * The saved baseline is what the server acknowledged, not what was
           * asked for.
           *
           * `saveContent` reports the version its `BEFORE UPDATE` trigger wrote,
           * and that is the version the next save must be based on. Adopting a
           * local timestamp instead is how the editor ends up conflicting with
           * itself on the next autosave.
           */
          setPageStatus(saveStatus);
          setSavedBody(newBody);
          setRecoveredDraft(null);
          setAutosaveFailure(null);
          clearDraft(draftScope);
          router.refresh();
          return { success: true, updatedAt: res.data?.updatedAt };
        } else if (isStaleConflict(res.error)) {
          if (documentEpochRef.current !== saveEpoch) {
            return { success: true, stale: true };
          }
          /**
           * Someone else wrote this page while it was open.
           *
           * The previous behaviour was a toast, which is indistinguishable from
           * every other failure and leaves the operator clicking Save into a
           * wall. The document is still on screen and still unsaved, so say
           * that, and offer the one action that resolves it.
           */
          toast.error(
            'This page was edited by someone else. Reload to see their version before saving.',
            { duration: 8000 }
          );
          return { success: false, error: res.error };
        } else {
          if (documentEpochRef.current !== saveEpoch) {
            return { success: true, stale: true };
          }
          toast.error(res.error || 'Failed to save changes to backend');
          return { success: false, error: res.error };
        }
      } catch (err) {
        if (documentEpochRef.current !== saveEpoch) {
          return { success: true, stale: true };
        }
        const errorMsg = err instanceof Error ? err.message : 'Error syncing with backend';
        toast.error(errorMsg);
        return { success: false, error: errorMsg };
      } finally {
        setSavingBackend(false);
      }
    },
    [
      activeRegion,
      activeRegionId,
      contentRow,
      describeUnsaveableDocument,
      documentSlug,
      draftScope,
      pageFeaturedImage,
      pageTitle,
      pathname,
      router,
      saveContentWithEdgeApi,
      target,
    ]
  );
}
