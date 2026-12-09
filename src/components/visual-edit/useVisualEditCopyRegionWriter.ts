'use client';

import { useCallback } from 'react';
import type { Block } from '@/lib/blocks';
import { parseHtml, serializeBlocks } from '@/lib/blocks';
import { COPY_REGION_VERSION_ATTR, copyRegionSlug } from '@/lib/copy-regions';
import type { VisualContentRow } from '@/types/unified';
import { type CopyRegionSaveResult, useBlockWriter } from './useBlockWriter';
import type { useVisualEditContentWriter } from './useVisualEditBackend';
import type { VisualEditComposerApi } from './useVisualEditComposer';
import { carrySessionBlockIds } from './visual-edit-overlay-helpers';

export interface VisualEditCopyRegionWriterScope {
  document: {
    activeRegion: { label?: string } | null;
    activeRegionId: string | null;
    contentRow: VisualContentRow | null;
    blocksRef: { current: Block[] };
    selectedBlockIdsRef: { current: Set<string> };
    composer: VisualEditComposerApi;
    setContentRow: (update: (previous: VisualContentRow | null) => VisualContentRow | null) => void;
    setSavedBody: (body: string) => void;
    setRecoveredDraft: (blocks: Block[] | null) => void;
    setAutosaveFailure: (failure: { scope: string; snapshot: string } | null) => void;
    clearDraft: () => void;
    draftScope: string;
    documentReadRefusal: () => string | null;
  };
  persist: {
    commitBlocks: (blocks: Block[], key?: string | null) => void;
    persistBlocks: (blocks: Block[], message?: string) => Promise<{ success: boolean }>;
    saveContent: ReturnType<typeof useVisualEditContentWriter>;
    setSaving: (saving: boolean) => void;
    refresh: () => void;
    documentEpoch: () => number;
    router: Parameters<typeof useBlockWriter>[0]['router'];
  };
}

export function useVisualEditCopyRegionWriter(scope: VisualEditCopyRegionWriterScope) {
  const { document: doc, persist } = scope;

  const handleCopyRegionSaved = useCallback(
    (copyRegionId: string, regionBody: string, saved: CopyRegionSaveResult) => {
      const regionElement = document.querySelector<HTMLElement>(
        `[data-copy-region="${copyRegionId}"]`
      );
      if (regionElement)
        regionElement.setAttribute(COPY_REGION_VERSION_ATTR, saved.updatedAt ?? '');
      if (copyRegionId !== doc.activeRegionId) return;
      const parsed = carrySessionBlockIds(parseHtml(regionBody), doc.blocksRef.current, {
        openIndex: doc.composer.readState().blockIndex,
        selectedIds: [...doc.selectedBlockIdsRef.current],
        batchIds: doc.composer.readState().selectedIds,
      });
      const nextBody = serializeBlocks(parsed);
      persist.commitBlocks(parsed, `copy-region:${copyRegionId}`);
      doc.setSavedBody(nextBody);
      doc.setContentRow((previous) => {
        if (previous?.slug === copyRegionSlug(copyRegionId)) {
          return {
            ...previous,
            body: nextBody,
            updated_at: saved.updatedAt,
            published_at: saved.publishedAt ?? previous.published_at,
          };
        }
        if (previous) return previous;
        return {
          id: saved.id,
          title: doc.activeRegion?.label || copyRegionId,
          slug: copyRegionSlug(copyRegionId),
          excerpt: null,
          type: 'page',
          status: 'publish',
          body: nextBody,
          featured_image: null,
          metadata: {},
          updated_at: saved.updatedAt,
          created_at: new Date().toISOString(),
          published_at: saved.publishedAt ?? new Date().toISOString(),
        };
      });
      doc.setRecoveredDraft(null);
      doc.setAutosaveFailure(null);
      doc.clearDraft();
    },
    [doc, persist]
  );

  const getCopyRegionVersion = useCallback(
    (copyRegionId: string) => {
      if (copyRegionId !== doc.activeRegionId) return null;
      if (doc.contentRow?.slug !== copyRegionSlug(copyRegionId)) return null;
      return { updatedAt: doc.contentRow.updated_at };
    },
    [doc.activeRegionId, doc.contentRow]
  );

  const { writeToCopyRegion, writeToBlock } = useBlockWriter({
    commitBlocks: persist.commitBlocks,
    handlePersistBlocks: persist.persistBlocks,
    saveContentWithEdgeApi: persist.saveContent,
    setSavingBackend: persist.setSaving,
    onCopyRegionSaved: handleCopyRegionSaved,
    getCopyRegionVersion,
    router: persist.router,
    getDocumentEpoch: persist.documentEpoch,
    documentReadRefusal: doc.documentReadRefusal,
  });

  return { writeToCopyRegion, writeToBlock };
}
