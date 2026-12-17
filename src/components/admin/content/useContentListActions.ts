'use client';

import { useState } from 'react';
import { toast } from 'sonner';
import { type ContentListRow, deleteContent, setContentStatus } from '@/lib/actions/content';

export interface ContentListRouter {
  push: (href: string) => void;
  refresh: () => void;
}

export interface ContentListActions {
  busyId: number | null;
  handleToggle: (row: ContentListRow) => Promise<void>;
  handleDelete: (row: ContentListRow) => Promise<void>;
}

/**
 * The list's publish and delete transitions, with their busy state and copy.
 *
 * One hook owns both writes so the table only renders controls and the list
 * page does not repeat the toast/refresh choreography. The busy flag clears in
 * `finally`: a rejected action used to leave that row's controls disabled for
 * the rest of the session.
 */
export function useContentListActions(router: ContentListRouter): ContentListActions {
  const [busyId, setBusyId] = useState<number | null>(null);

  const handleToggle = async (row: ContentListRow) => {
    setBusyId(row.id);
    try {
      const next = row.status === 'publish' ? 'draft' : 'publish';
      const result = await setContentStatus(row.id, next);
      if (!result.success) {
        if (next === 'publish') {
          /*
           * The link rule refuses the publish and tells the author to go ahead
           * anyway, but this list has no banner and no body to check. Send them
           * to the page, where the editor's banner owns that decision.
           */
          toast.error(result.error, {
            action: {
              label: 'Open page',
              onClick: () => router.push(`/admin/content/${row.id}`),
            },
          });
        } else {
          toast.error(result.error);
        }
        return;
      }
      toast.success(next === 'publish' ? `Published “${row.title}”` : `Moved to drafts`);
      router.refresh();
    } catch {
      toast.error('Content could not be updated');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (row: ContentListRow) => {
    // No confirm() here: the row's ConfirmAction only calls this from its
    // inline confirm step, which already named the page and the consequence.
    setBusyId(row.id);
    try {
      const result = await deleteContent(row.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success('Content deleted');
      router.refresh();
    } catch {
      toast.error('Content could not be deleted');
    } finally {
      setBusyId(null);
    }
  };

  return { busyId, handleToggle, handleDelete };
}
