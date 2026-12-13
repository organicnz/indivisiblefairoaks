'use client';

import { useCallback } from 'react';
import { toast } from 'sonner';
import { saveContent } from '@/lib/actions/content';
import { getCRMEdgeFunctionHealth } from '@/lib/actions/crm';
import { getVisualPageContext } from '@/lib/actions/visual';
import { type Block, nextBlockId, serializeBlocks } from '@/lib/blocks';
import { describeOversizedBody } from '@/lib/content';
import type { LinkOverrideOptions } from '@/lib/content-links';
import { extractBlocksFromDOM } from '@/lib/visual-edit/extract-blocks-from-dom';
import type { BackendStatus, BackendSummary, VisualPageContext } from '@/types/unified';
import type { VisualEditDocumentLoadApi } from './useVisualEditDocumentLoad';

export function useVisualEditBackendHealth(scope: {
  pathname: string;
  setStatusLoading: (loading: boolean) => void;
  setBackendStatus: (status: BackendStatus) => void;
  setBackendSummary: (summary: BackendSummary) => void;
}) {
  const { pathname, setStatusLoading, setBackendStatus, setBackendSummary } = scope;
  return useCallback(async () => {
    setStatusLoading(true);
    try {
      try {
        setBackendStatus(await getCRMEdgeFunctionHealth());
      } catch {
        setBackendStatus({ database: false, storage: false, edgeFunction: false });
      }
      try {
        let context: VisualPageContext | null = null;
        try {
          const response = await fetch(
            `/api/visual-edit/context?pathname=${encodeURIComponent(pathname)}`
          );
          if (response.ok) context = (await response.json()) as VisualPageContext;
        } catch {
          // Fall through to the server action.
        }
        if (!context) context = await getVisualPageContext({ pathname });
        setBackendSummary({
          crmTotal: context.crmStats?.totalContacts ?? null,
          segments: context.segmentsUnavailable ? null : context.segments.length,
          segmentsTruncated: context.segmentsTruncated,
          gallery: context.catalog.galleryPhotos,
          events: context.catalog.events,
          mediaItems: context.mediaUnavailable ? null : context.media.items.length,
          mediaTruncated: context.mediaUnavailable ? false : context.media.items.length >= 60,
          revisionsTruncated: context.revisionsUnavailable ? null : context.revisionsTruncated,
        });
      } catch {
        // Summary is enrichment, not the probe.
      }
    } finally {
      setStatusLoading(false);
    }
  }, [pathname, setBackendStatus, setBackendSummary, setStatusLoading]);
}

/** Save through the edge endpoint, falling back to the server action. */
export function useVisualEditContentWriter() {
  return useCallback(
    async (payload: Parameters<typeof saveContent>[0], options?: LinkOverrideOptions) => {
      const requestBody =
        options?.allowBrokenLinks === true ? { ...payload, allowBrokenLinks: true } : payload;
      try {
        const response = await fetch('/api/visual-edit/content', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(requestBody),
        });
        if (response.ok) {
          const json = await response.json();
          if (json.success && json.data) return { success: true as const, data: json.data };
        }
        if (response.status >= 400 && response.status < 500 && response.status !== 404) {
          let message = `Save failed (${response.status})`;
          try {
            const json = await response.json();
            if (json?.error) message = json.error;
          } catch {
            // Keep the status message.
          }
          return { success: false as const, error: message };
        }
      } catch {
        // Fall back.
      }
      return options ? await saveContent(payload, options) : await saveContent(payload);
    },
    []
  );
}

export interface InitializePageScope {
  documentSlug: string | null;
  activeRegionId: string | null;
  activeRegionLabel: string | null;
  targetLabel: string | null;
  blocks: Block[];
  rootRef: { current: HTMLElement | null };
  findRoot: () => HTMLElement | null;
  describeUnsaveable: () => string | null;
  refuseOpenDraftReplacement: () => boolean;
  setSaving: (saving: boolean) => void;
  save: ReturnType<typeof useVisualEditContentWriter>;
  load: VisualEditDocumentLoadApi;
  refresh: () => void;
}

/** Connect a rendered document to a CMS row. */
export function useInitializeVisualPage(scope: InitializePageScope) {
  return async (options?: LinkOverrideOptions) => {
    const slug = scope.documentSlug ?? 'home';
    const refusal = scope.describeUnsaveable();
    if (refusal) {
      toast.error(refusal);
      return;
    }
    if (scope.refuseOpenDraftReplacement()) return;
    const title =
      (scope.activeRegionId ? scope.activeRegionLabel : null) ||
      document.querySelector('h1')?.textContent?.trim() ||
      scope.targetLabel ||
      slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const root = scope.rootRef.current || scope.findRoot();
    const blocks =
      scope.blocks.length > 0
        ? scope.blocks
        : root
          ? extractBlocksFromDOM(root)
          : [{ id: nextBlockId(), type: 'paragraph' as const, html: 'Add section copy here...' }];
    const body = serializeBlocks(blocks);
    const oversized = describeOversizedBody(body, 'page');
    if (oversized) {
      toast.error(oversized);
      return;
    }
    scope.setSaving(true);
    try {
      const result = await scope.save(
        { title, slug, body, type: 'page', status: 'publish' },
        options
      );
      if (result.success && result.data) {
        toast.success(`Page "${title}" connected to Supabase CMS!`);
        scope.load.allowSameDocumentReload();
        await scope.load.load();
        scope.refresh();
      } else {
        // A refused override still has the server's reason: the destination
        // that went missing between the check and the write. Do not replace it
        // with a generic failure the author cannot act on.
        toast.error(
          'error' in result && result.error
            ? result.error
            : 'Failed to initialize page in Supabase CMS'
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Error initializing page');
    } finally {
      scope.setSaving(false);
    }
  };
}
