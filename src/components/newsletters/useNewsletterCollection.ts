'use client';

import { useCallback, useState } from 'react';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import { mergeNewsletterRows, sortNewsletters } from '@/lib/news-text';
import {
  type NewsletterCollectionCopy,
  type NewsletterCollectionEffects,
  type NewsletterCollectionRowFor,
  type NewsletterCollectionSurface,
  newsletterCollectionCopy,
  newsletterDeleteOutcome,
  newsletterDeleteRejectedOutcome,
  projectNewsletterCollectionRow,
} from './newsletter-collection';
import { newsletterCollectionEffects } from './newsletter-collection-effects';

export type {
  NewsletterCollectionCopy,
  NewsletterCollectionEffects,
  NewsletterCollectionNotice,
  NewsletterCollectionRow,
  NewsletterCollectionRowFor,
  NewsletterCollectionSurface,
} from './newsletter-collection';

export interface NewsletterCollectionOptions<S extends NewsletterCollectionSurface> {
  initialRows?: readonly NewsletterCollectionRowFor<S>[];
  /** Selects the surface's row projection and toast copy profile. */
  surface: S;
  /** Override the shared surface copy profile. */
  copy?: NewsletterCollectionCopy;
  /** Delete and notification ports; defaults to the shared runtime adapter. */
  effects?: NewsletterCollectionEffects;
  /** Extra work after a save is merged into the list (for example, parent refresh). */
  onSaved?: () => void;
  /** Extra work after a row is deleted (for example, parent refresh). */
  onDeleted?: () => void;
}

export interface NewsletterCollection<S extends NewsletterCollectionSurface> {
  newsletters: NewsletterCollectionRowFor<S>[];
  /** Replace the list after a server or API load; rows are kept in archive order. */
  replaceNewsletters: (rows: readonly NewsletterCollectionRowFor<S>[]) => void;
  /**
   * Merge a saved editor record into the list, removing a stale slug after a
   * rename. This is the save callback both bulletin lists pass to their editor.
   */
  applySavedNewsletter: (savedRecord: CivicNewsletterRecord, previousSlug: string | null) => void;
  /** Delete through the injected action and remove the row only on success. */
  deleteNewsletter: (slug: string, title: string) => Promise<void>;
}

/**
 * The one local bulletin list and its write transitions.
 *
 * The public archive and the admin manager share this hook, but no longer
 * duplicate row projection or toast copy: `surface` selects both from
 * `newsletter-collection.ts`; the consuming lists call the policy's
 * result-state rule. The hook still does not fetch, filter, authorize,
 * persist, render, navigate or own the editor dialog lifecycle.
 */
export function useNewsletterCollection<S extends NewsletterCollectionSurface>({
  initialRows,
  surface,
  copy,
  effects = newsletterCollectionEffects,
  onSaved,
  onDeleted,
}: NewsletterCollectionOptions<S>): NewsletterCollection<S> {
  const [newsletters, setNewsletters] = useState<NewsletterCollectionRowFor<S>[]>(() =>
    sortNewsletters(initialRows ?? [])
  );
  const resolvedCopy = copy ?? newsletterCollectionCopy(surface);

  const replaceNewsletters = useCallback((rows: readonly NewsletterCollectionRowFor<S>[]) => {
    setNewsletters(sortNewsletters(rows));
  }, []);

  const applySavedNewsletter = useCallback(
    (savedRecord: CivicNewsletterRecord, previousSlug: string | null) => {
      const savedRow = projectNewsletterCollectionRow(savedRecord, surface);
      setNewsletters((previous) => mergeNewsletterRows(previous, savedRow, previousSlug));
      if (resolvedCopy.savedMessage) effects.notify.success(resolvedCopy.savedMessage(savedRecord));
      onSaved?.();
    },
    [effects, onSaved, resolvedCopy, surface]
  );

  const deleteNewsletter = useCallback(
    async (slug: string, title: string) => {
      try {
        const result = await effects.deleteNewsletter(slug);
        const outcome = newsletterDeleteOutcome({ result, title, copy: resolvedCopy });
        if (!outcome.removed) {
          effects.notify.error(outcome.message);
          return;
        }
        setNewsletters((previous) => previous.filter((item) => item.slug !== slug));
        effects.notify.success(outcome.message);
        onDeleted?.();
      } catch (error) {
        effects.notify.error(
          newsletterDeleteRejectedOutcome({ error, copy: resolvedCopy }).message
        );
      }
    },
    [effects, onDeleted, resolvedCopy]
  );

  return { newsletters, replaceNewsletters, applySavedNewsletter, deleteNewsletter };
}
