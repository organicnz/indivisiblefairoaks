'use client';

import { useCallback, useState } from 'react';
import { toast } from 'sonner';
import { type CivicNewsletterRecord, deleteCivicNewsletter } from '@/lib/actions/civic';
import { mergeNewsletterRows, type NewsletterTextFields, sortNewsletters } from '@/lib/news-text';

/** The fields every bulletin collection needs to sort and match rows. */
export type NewsletterCollectionRow = NewsletterTextFields & { slug: string };

export interface NewsletterCollectionOptions<T extends NewsletterCollectionRow> {
  initialRows?: readonly T[];
  /** Project an editor record onto the list's row shape. */
  rowFromRecord: (record: CivicNewsletterRecord) => T;
  /** Toast after a successful save. Omit when the editor save already reports it. */
  savedMessage?: (record: CivicNewsletterRecord) => string;
  /** Toast after a successful delete. */
  deletedMessage: (title: string) => string;
  /** Fallback error when the delete action fails without a message. */
  deleteFailedMessage: string;
  /** Copy for a delete call that rejects instead of returning a result. */
  deleteRejectedMessage: (error: unknown) => string;
  /** Extra work after a save is merged into the list (for example, parent refresh). */
  onSaved?: () => void;
  /** Extra work after a row is deleted (for example, parent refresh). */
  onDeleted?: () => void;
}

export interface NewsletterCollection<T extends NewsletterCollectionRow> {
  newsletters: T[];
  /** Replace the list after a server or API load; rows are kept in archive order. */
  replaceNewsletters: (rows: readonly T[]) => void;
  /**
   * Merge a saved editor record into the list, removing a stale slug after a
   * rename. This is the save callback both bulletin lists pass to their editor.
   */
  applySavedNewsletter: (savedRecord: CivicNewsletterRecord, previousSlug: string | null) => void;
  /** Delete through the shared action and remove the row only on success. */
  deleteNewsletter: (slug: string, title: string) => Promise<void>;
}

/**
 * The one local bulletin list and its write transitions.
 *
 * The public archive and the admin manager each kept their own copy of the
 * sorted row state, the rename-safe merge after an editor save, and the delete
 * call that removes the row only when the action succeeds. That duplication let
 * the two lists disagree about what a successful delete or rename means. This
 * hook owns those list mutations; each surface keeps only its data source,
 * loading UI, filters and the toast copy/callbacks it needs.
 *
 * It deliberately does not fetch rows, filter them, convert public query rows
 * (callers pass the conversion), or own the editor dialog lifecycle.
 */
export function useNewsletterCollection<T extends NewsletterCollectionRow>({
  initialRows,
  rowFromRecord,
  savedMessage,
  deletedMessage,
  deleteFailedMessage,
  deleteRejectedMessage,
  onSaved,
  onDeleted,
}: NewsletterCollectionOptions<T>): NewsletterCollection<T> {
  const [newsletters, setNewsletters] = useState<T[]>(() => sortNewsletters(initialRows ?? []));

  const replaceNewsletters = useCallback((rows: readonly T[]) => {
    setNewsletters(sortNewsletters(rows));
  }, []);

  const applySavedNewsletter = useCallback(
    (savedRecord: CivicNewsletterRecord, previousSlug: string | null) => {
      setNewsletters((previous) =>
        mergeNewsletterRows(previous, rowFromRecord(savedRecord), previousSlug)
      );
      if (savedMessage) toast.success(savedMessage(savedRecord));
      onSaved?.();
    },
    [onSaved, rowFromRecord, savedMessage]
  );

  const deleteNewsletter = useCallback(
    async (slug: string, title: string) => {
      try {
        const result = await deleteCivicNewsletter(slug);
        if (!result.success) {
          toast.error(result.error || deleteFailedMessage);
          return;
        }
        setNewsletters((previous) => previous.filter((item) => item.slug !== slug));
        toast.success(deletedMessage(title));
        onDeleted?.();
      } catch (error) {
        toast.error(deleteRejectedMessage(error));
      }
    },
    [deleteFailedMessage, deleteRejectedMessage, deletedMessage, onDeleted]
  );

  return { newsletters, replaceNewsletters, applySavedNewsletter, deleteNewsletter };
}
