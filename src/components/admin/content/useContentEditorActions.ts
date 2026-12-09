'use client';

import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import type { DocumentSession } from '@/components/admin/editorial/useDocumentSession';
import {
  type ContentRevision,
  deleteContent,
  duplicateContent,
  getContentForEdit,
  getContentRevisions,
  restoreContentRevision,
} from '@/lib/actions/content';
import { fieldsFromRow } from './content-editor-model';
import type { EditorFields } from './editor-fields';

interface ContentEditorRouter {
  push(href: string): void;
  refresh(): void;
}

/**
 * Duplicate, delete and version history.
 *
 * These are the actions that write a row other than the editor's own save. A
 * revision restore re-reads the whole row because it writes title, slug, hero
 * and body together; the editor must reflect all of it, and the version
 * precondition must adopt the timestamp the restore itself moved.
 */
export function useContentEditorActions({
  contentId,
  session,
  applyFields,
  expectedUpdatedAt,
  router,
}: {
  contentId?: number;
  session: DocumentSession<EditorFields>;
  applyFields: (fields: EditorFields) => void;
  expectedUpdatedAt: { current: string | null };
  router: ContentEditorRouter;
}) {
  const [revisions, setRevisions] = useState<ContentRevision[]>([]);
  const [showRevisions, setShowRevisions] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  const toggleRevisions = useCallback(() => {
    setShowRevisions((visible) => !visible);
  }, []);

  const loadRevisions = useCallback(async () => {
    if (!contentId) return;
    const result = await getContentRevisions(contentId);
    if (result.success) setRevisions(result.data.revisions);
    else toast.error(result.error);
  }, [contentId]);

  const handleDelete = useCallback(async () => {
    if (!contentId) return;
    // No confirm() here: ConfirmAction only calls this from its inline confirm
    // step, which already named the page and the consequence.
    try {
      const result = await deleteContent(contentId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success('Page deleted');
      router.push('/admin/content');
      router.refresh();
    } catch {
      // ConfirmAction does not await its callback, so a rejected server action
      // became an unhandled rejection with the page still sitting there and no
      // message explaining why.
      toast.error('Page could not be deleted');
    }
  }, [contentId, router]);

  const handleDuplicate = useCallback(async () => {
    if (!contentId) return;
    const result = await duplicateContent(contentId);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success('Duplicated as a draft');
    router.push(`/admin/content/${result.data.id}`);
    router.refresh();
  }, [contentId, router]);

  const handleRestore = useCallback(
    async (revisionId: number) => {
      if (!contentId) return;
      // No confirm() here: the panel only calls this from its inline confirm
      // step, which already showed what the restore will change.
      const result = await restoreContentRevision(contentId, revisionId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      // Re-read rather than patching local state: a restore writes title, slug
      // and body together, and the editor has to reflect all of it.
      const reloaded = await getContentForEdit(contentId);
      if (reloaded) {
        // A restore writes the row, so its version moved. Without adopting it
        // here the very next autosave would compare against a timestamp the
        // restore itself invalidated and refuse the author's own document.
        // Undo, redo and draft recovery deliberately do not move it: they only
        // rearrange a document already in hand.
        expectedUpdatedAt.current = reloaded.updated_at ?? null;
        const restoredFields = fieldsFromRow(reloaded);
        applyFields(restoredFields);
        // The baseline must describe the row the server now has. `applyFields`
        // canonicalizes the on-screen body through the document handle; this
        // snapshot is the raw row, exactly as the restore wrote it.
        session.markSaved(restoredFields);
      }
      const history = await getContentRevisions(contentId);
      if (history.success) setRevisions(history.data.revisions);
      toast.success('Version restored');
      router.refresh();
    },
    [applyFields, contentId, expectedUpdatedAt, router, session]
  );

  return {
    revisions,
    showRevisions,
    toggleRevisions,
    showPreview,
    setShowPreview,
    loadRevisions,
    restoreRevision: handleRestore,
    deletePage: handleDelete,
    duplicatePage: handleDuplicate,
  };
}
