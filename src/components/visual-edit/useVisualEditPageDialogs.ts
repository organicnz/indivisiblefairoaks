'use client';

import { useCallback } from 'react';
import { toast } from 'sonner';
import {
  type ContentInput,
  type ContentRevision,
  getContentRevisions,
} from '@/lib/actions/content';
import { type Block, serializeBlocks } from '@/lib/blocks';
import type { LinkOverrideOptions } from '@/lib/content-links';
import { copyRegionSlug } from '@/lib/copy-regions';
import type { VisualContentRow } from '@/types/unified';
import { saveVisualEditPageSettings } from './saveVisualEditPageSettings';
import { useVisualEditRevisionRestore } from './useVisualEditRevisionRestore';

type SaveContent = (
  payload: ContentInput,
  options?: LinkOverrideOptions
) => Promise<{
  success: boolean;
  data?: { id: number; updatedAt: string; publishedAt?: string | null } | null;
  error?: string;
}>;

export interface VisualEditPageDialogsScope {
  document: {
    contentRow: VisualContentRow | null;
    activeRegionId: string | null;
    pageTitle: string;
    pageSlug: string;
    pageStatus: 'publish' | 'draft';
    pageFeaturedImage: string;
    documentSlug: string | null;
    pathname: string;
    draftScope: string;
    blocksRef: { current: Block[] };
    documentReadRefusal: () => string | null;
    describeUnsaveableDocument: () => string | null;
    setContentRow: (update: (previous: VisualContentRow | null) => VisualContentRow | null) => void;
    setSavedBody: (body: string) => void;
    setRecoveredDraft: (blocks: Block[] | null) => void;
  };
  sessions: {
    inlineSessionRef: { current: unknown };
    imageSessionRef: { current: unknown };
    composerOpen: () => boolean;
    dirtyRef: { current: boolean };
  };
  revisions: {
    contentId: number | null;
    setOpen: (open: boolean) => void;
    setContentId: (id: number | null) => void;
    setLoading: (loading: boolean) => void;
    setRevisions: (revisions: ContentRevision[]) => void;
  };
  persist: {
    setSavingBackend: (saving: boolean) => void;
    saveContent: SaveContent;
    loadApi: import('./useVisualEditDocumentLoad').VisualEditDocumentLoadApi;
    refresh: () => void;
  };
  setSettingsOpen: (open: boolean) => void;
  refuseOpenDraftReplacement: () => boolean;
  clearDraft: () => void;
}

export function useVisualEditPageDialogs(scope: VisualEditPageDialogsScope) {
  const { document: doc, sessions, revisions, persist } = scope;

  const handleOpenRevisions = useCallback(async () => {
    const refusal = doc.documentReadRefusal();
    if (refusal) {
      toast.error(refusal);
      return;
    }
    if (sessions.inlineSessionRef.current) {
      toast.info('Save or cancel the inline text edit before viewing revisions.');
      return;
    }
    if (sessions.imageSessionRef.current) {
      toast.info('Save or cancel the image edit before viewing revisions.');
      return;
    }
    if (sessions.composerOpen()) {
      toast.info('Close the composer before viewing revisions.');
      return;
    }
    if (!doc.contentRow) {
      toast.info('Connect this page to Supabase CMS first to access revision history');
      return;
    }
    revisions.setOpen(true);
    revisions.setContentId(doc.contentRow.id);
    revisions.setLoading(true);
    try {
      const res = await getContentRevisions(doc.contentRow.id);
      if (res.success && res.data) revisions.setRevisions(res.data.revisions);
      else toast.error('Failed to load page revisions');
    } catch {
      toast.error('Failed to load page revisions');
    } finally {
      revisions.setLoading(false);
    }
  }, [doc.contentRow, doc.documentReadRefusal, sessions, revisions]);

  const openPageSettings = useCallback(() => {
    const refusal = doc.documentReadRefusal();
    if (refusal) {
      toast.error(refusal);
      return;
    }
    if (sessions.inlineSessionRef.current) {
      toast.info('Save or cancel the inline text edit before opening page settings.');
      return;
    }
    if (sessions.imageSessionRef.current) {
      toast.info('Save or cancel the image edit before opening page settings.');
      return;
    }
    if (sessions.composerOpen()) {
      toast.info('Close the composer before opening page settings.');
      return;
    }
    scope.setSettingsOpen(true);
  }, [doc.documentReadRefusal, sessions, scope]);

  const handleRestoreRevision = useVisualEditRevisionRestore({
    contentRow: doc.contentRow,
    revisionsContentId: revisions.contentId,
    documentReadRefusal: doc.documentReadRefusal,
    isDirty: () => sessions.dirtyRef.current,
    refuseOpenDraftReplacement: scope.refuseOpenDraftReplacement,
    setSavingBackend: persist.setSavingBackend,
    setIsRevisionsOpen: revisions.setOpen,
    setRevisions: revisions.setRevisions,
    setRevisionsContentId: revisions.setContentId,
    load: persist.loadApi,
    refresh: persist.refresh,
  });

  const handleSavePageSettings = (event: React.FormEvent, options?: LinkOverrideOptions) =>
    saveVisualEditPageSettings(scope, event, options);

  return { handleOpenRevisions, openPageSettings, handleRestoreRevision, handleSavePageSettings };
}
