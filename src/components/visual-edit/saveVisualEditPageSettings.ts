import { toast } from 'sonner';
import { serializeBlocks } from '@/lib/blocks';
import type { LinkOverrideOptions } from '@/lib/content-links';
import { copyRegionSlug } from '@/lib/copy-regions';
import type { VisualEditPageDialogsScope } from './useVisualEditPageDialogs';
import { visualEditContentPayload, visualEditFallbackSlug } from './visual-edit-document-mapping';
import { visualEditRowAfterWrite, visualEditRowFromSaved } from './visual-edit-row-adoption';
import { visualEditSessionBlocker } from './visual-edit-session-guard';

export async function saveVisualEditPageSettings(
  scope: VisualEditPageDialogsScope,
  event: React.FormEvent,
  options?: LinkOverrideOptions
) {
  const { document: doc, sessions, persist } = scope;
  event.preventDefault();
  const refusal = doc.describeUnsaveableDocument();
  if (refusal) {
    toast.error(refusal);
    return;
  }
  const blocked = visualEditSessionBlocker(
    {
      inlineEditOpen: Boolean(sessions.inlineSessionRef.current),
      imageEditOpen: Boolean(sessions.imageSessionRef.current),
      composerOpen: sessions.composerOpen(),
    },
    'saving page settings'
  );
  if (blocked) {
    toast.info(blocked);
    return;
  }
  persist.setSavingBackend(true);
  try {
    const slug =
      (doc.activeRegionId
        ? copyRegionSlug(doc.activeRegionId)
        : doc.pageSlug || doc.documentSlug) || visualEditFallbackSlug(doc.pathname);
    const persistedBody = serializeBlocks(doc.blocksRef.current);
    const res = await persist.saveContent(
      visualEditContentPayload({
        row: doc.contentRow,
        title: doc.pageTitle,
        slug,
        status: doc.pageStatus,
        body: persistedBody,
        featuredImage: doc.pageFeaturedImage || null,
      }),
      options
    );
    if (!res.success) {
      toast.error(res.error || 'Failed to update page settings');
      return;
    }
    toast.success('Page settings saved to Supabase');
    const saved = res.data;
    doc.setContentRow((previous) => {
      if (previous) {
        return visualEditRowAfterWrite(
          previous,
          {
            title: doc.pageTitle,
            slug,
            body: persistedBody,
            featuredImage: doc.pageFeaturedImage || null,
            status: doc.pageStatus,
            updatedAt: saved?.updatedAt,
            publishedAt: saved?.publishedAt,
          },
          { now: () => new Date().toISOString(), publishFallback: true }
        );
      }
      if (!saved) return previous;
      return visualEditRowFromSaved({
        data: saved,
        title: doc.pageTitle,
        slug,
        status: doc.pageStatus,
        body: persistedBody,
        featuredImage: doc.pageFeaturedImage || null,
        now: () => new Date().toISOString(),
      });
    });
    doc.setSavedBody(persistedBody);
    doc.setRecoveredDraft(null);
    scope.clearDraft();
    scope.setSettingsOpen(false);
    persist.refresh();
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'Error updating page');
  } finally {
    persist.setSavingBackend(false);
  }
}
