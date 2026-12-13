import { toast } from 'sonner';
import { type Block, serializeBlocks } from '@/lib/blocks';
import type { LinkOverrideOptions } from '@/lib/content-links';
import { copyRegionSlug } from '@/lib/copy-regions';
import type { VisualEditPageDialogsScope } from './useVisualEditPageDialogs';

export async function saveVisualEditPageSettings(
  scope: VisualEditPageDialogsScope,
  event: React.FormEvent,
  options?: LinkOverrideOptions
) {
  const { document: doc, sessions, revisions, persist } = scope;
  event.preventDefault();
  const refusal = doc.describeUnsaveableDocument();
  if (refusal) {
    toast.error(refusal);
    return;
  }
  if (sessions.inlineSessionRef.current) {
    toast.info('Save or cancel the inline text edit before saving page settings.');
    return;
  }
  if (sessions.imageSessionRef.current) {
    toast.info('Save or cancel the image edit before saving page settings.');
    return;
  }
  if (sessions.composerOpen()) {
    toast.info('Close the composer before saving page settings.');
    return;
  }
  persist.setSavingBackend(true);
  try {
    let slug = doc.activeRegionId
      ? copyRegionSlug(doc.activeRegionId)
      : doc.pageSlug || doc.documentSlug;
    if (!slug) {
      slug =
        doc.pathname === '/' || doc.pathname === ''
          ? 'home'
          : doc.pathname
              .replace(/^\//, '')
              .replace(/[^a-z0-9-]/gi, '-')
              .toLowerCase();
    }
    const persistedBody = serializeBlocks(doc.blocksRef.current);
    const res = await persist.saveContent(
      {
        id: doc.contentRow?.id,
        title: doc.pageTitle,
        slug,
        excerpt: doc.contentRow?.excerpt || null,
        type: (doc.contentRow?.type as 'page' | 'post') || 'page',
        status: doc.pageStatus,
        body: persistedBody,
        featuredImage: doc.pageFeaturedImage || null,
        publishedAt: doc.contentRow?.published_at ?? undefined,
        expectedUpdatedAt: doc.contentRow?.updated_at ?? undefined,
        metadata: doc.contentRow?.metadata ?? {},
      },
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
        return {
          ...previous,
          title: doc.pageTitle,
          slug,
          body: persistedBody,
          featured_image: doc.pageFeaturedImage || null,
          status: doc.pageStatus,
          updated_at: saved?.updatedAt ?? previous.updated_at,
          published_at:
            saved?.publishedAt ??
            previous.published_at ??
            (doc.pageStatus === 'publish' ? new Date().toISOString() : null),
        };
      }
      if (!saved) return previous;
      return {
        id: saved.id,
        title: doc.pageTitle,
        slug,
        excerpt: null,
        type: 'page',
        status: doc.pageStatus,
        body: persistedBody,
        featured_image: doc.pageFeaturedImage || null,
        metadata: {},
        updated_at: saved.updatedAt,
        created_at: new Date().toISOString(),
        published_at:
          saved.publishedAt ?? (doc.pageStatus === 'publish' ? new Date().toISOString() : null),
      };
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
