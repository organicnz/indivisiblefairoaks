'use client';

import { toast } from 'sonner';
import { restoreContentRevision } from '@/lib/actions/content';
import type { VisualContentRow } from '@/types/unified';
import type { VisualEditDocumentLoadApi } from './useVisualEditDocumentLoad';

export interface VisualEditRevisionRestoreScope {
  contentRow: VisualContentRow | null;
  revisionsContentId: number | null;
  documentReadRefusal: () => string | null;
  isDirty: () => boolean;
  refuseOpenDraftReplacement: () => boolean;
  setSavingBackend: (saving: boolean) => void;
  setIsRevisionsOpen: (open: boolean) => void;
  setRevisions: (revisions: []) => void;
  setRevisionsContentId: (id: number | null) => void;
  load: VisualEditDocumentLoadApi;
  refresh: () => void;
}

/**
 * Restore a published revision as the document.
 *
 * The server replaces the row, so this must refuse while local work would be
 * lost, and it must reload the acknowledged body instead of keeping the old
 * baseline. A revision from another row is closed rather than restored.
 */
export function useVisualEditRevisionRestore(
  scope: VisualEditRevisionRestoreScope
): (revisionId: number) => Promise<void> {
  return async (revisionId) => {
    const refusal = scope.documentReadRefusal();
    if (refusal) {
      toast.error(refusal);
      return;
    }
    if (scope.isDirty()) {
      toast.error('Save or discard the current page changes before restoring a revision.');
      return;
    }
    if (!scope.contentRow || scope.revisionsContentId !== scope.contentRow.id) {
      toast.error('That revision belongs to a different page. Reopen revisions for this page.');
      scope.setIsRevisionsOpen(false);
      scope.setRevisions([]);
      scope.setRevisionsContentId(null);
      return;
    }
    if (scope.refuseOpenDraftReplacement()) return;
    scope.setSavingBackend(true);
    try {
      const result = await restoreContentRevision(scope.contentRow.id, revisionId);
      if (result.success) {
        toast.success('Revision snapshot restored successfully');
        scope.setIsRevisionsOpen(false);
        scope.load.allowSameDocumentReload();
        await scope.load.load();
        scope.refresh();
      } else {
        toast.error(result.error || 'Failed to restore revision');
      }
    } catch {
      toast.error('Failed to restore revision');
    } finally {
      scope.setSavingBackend(false);
    }
  };
}
