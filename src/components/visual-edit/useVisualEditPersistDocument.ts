'use client';

import { useCallback } from 'react';
import type { Block } from '@/lib/blocks';
import type { LinkOverrideOptions } from '@/lib/content-links';
import type { VisualContentRow } from '@/types/unified';
import { adoptPersistedWrite } from './adoptPersistedWrite';
import type { useVisualEditContentWriter } from './useVisualEditBackend';
import { useVisualEditPersist } from './useVisualEditPersist';

export interface VisualEditPersistDocumentScope {
  document: {
    row: VisualContentRow | null;
    slug: string | null;
    pathname: string;
    regionId: string | null;
    regionLabel: string | null;
    title: string;
    featuredImage: string;
    targetLabel: string | null;
  };
  guards: {
    refusal: () => string | null;
    inlineEditOpen: () => boolean;
    documentEpoch: () => number;
    save: ReturnType<typeof useVisualEditContentWriter>;
    setSaving: (saving: boolean) => void;
  };
  adopt: {
    setContentRow: (update: (previous: VisualContentRow | null) => VisualContentRow | null) => void;
    setPageStatus: (status: 'publish' | 'draft') => void;
    setSavedBody: (body: string) => void;
    setRecoveredDraft: (blocks: Block[] | null) => void;
    setAutosaveFailure: (failure: { scope: string; snapshot: string } | null) => void;
    clearDraft: () => void;
    refresh: () => void;
  };
}

/**
 * The page-level write path and the single place that adopts its acknowledgement.
 * A save is only "saved" when the server returns the body; a refused or stale
 * write never moves the baseline.
 */
export function useVisualEditPersistDocument(scope: VisualEditPersistDocumentScope) {
  const persistDocument = useVisualEditPersist({
    document: {
      row: scope.document.row,
      slug: scope.document.slug,
      pathname: scope.document.pathname,
      regionId: scope.document.regionId,
      regionLabel: scope.document.regionLabel,
      title: scope.document.title,
      featuredImage: scope.document.featuredImage,
      targetLabel: scope.document.targetLabel,
    },
    guards: { refusal: scope.guards.refusal, inlineEditOpen: scope.guards.inlineEditOpen },
    lifecycle: {
      documentEpoch: scope.guards.documentEpoch,
      save: scope.guards.save,
      setSaving: scope.guards.setSaving,
    },
  });

  const handlePersistBlocks = useCallback(
    async (
      newBlocks: Block[],
      successMessage?: string,
      toastOptions?: { action?: { label: string; onClick: () => void } },
      statusOverride?: 'publish' | 'draft',
      options?: LinkOverrideOptions
    ) => {
      const result = await persistDocument(
        newBlocks,
        successMessage,
        toastOptions,
        statusOverride,
        options
      );
      if (!result.success || result.stale || !result.saved) return result;
      scope.adopt.setContentRow((previous) => adoptPersistedWrite(previous, result.saved!));
      scope.adopt.setPageStatus(result.saved.status);
      scope.adopt.setSavedBody(result.saved.body);
      scope.adopt.setRecoveredDraft(null);
      scope.adopt.setAutosaveFailure(null);
      scope.adopt.clearDraft();
      scope.adopt.refresh();
      return result;
    },
    [persistDocument, scope.adopt]
  );

  return handlePersistBlocks;
}
