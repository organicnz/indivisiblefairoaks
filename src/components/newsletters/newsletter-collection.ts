import type { CivicActionResult, CivicNewsletterRecord } from '@/lib/actions/civic';
import type { NewsletterTextFields } from '@/lib/news-text';
import type { NewsletterRow } from '@/lib/queries/civic';
import { newsletterRowFromRecord } from './newsletter-records';

/**
 * The bulletin collection policy shared by the public archive and admin manager.
 *
 * It owns the surface row-shape projection after a save, both surface toast
 * copy profiles, the delete result/rejection outcome mapping, the empty-result
 * state classification, and the injected
 * delete/notification effects port. It imports only types from the action
 * layer and is pure TypeScript: no runtime React, Sonner, server action, DOM,
 * fetch, authorization, persistence, rendering, navigation or editor dialog
 * lifecycle lives here.
 *
 * The default runtime binding for the effects port lives in
 * `newsletter-collection-effects.ts`; rendered empty-state state selection and
 * copy stay in `NewsletterEmptyState.tsx`, while the shared public panel shell
 * comes from `NewsEmptyStatePanel.tsx`.
 */
export type NewsletterCollectionRow = NewsletterTextFields & { slug: string };
export type NewsletterCollectionSurface = 'archive' | 'admin';
export type NewsletterCollectionRowFor<S extends NewsletterCollectionSurface> = S extends 'admin'
  ? CivicNewsletterRecord
  : NewsletterRow;

export interface NewsletterCollectionCopy {
  /** Toast after a successful save. Omit when the editor save already reports it. */
  savedMessage?: (record: CivicNewsletterRecord) => string;
  deletedMessage: (title: string) => string;
  deleteFailedMessage: string;
  deleteRejectedMessage: (error: unknown) => string;
}

export interface NewsletterCollectionNotice {
  success: (message: string) => void;
  error: (message: string) => void;
}

export interface NewsletterCollectionEffects {
  deleteNewsletter: (slug: string) => Promise<CivicActionResult>;
  notify: NewsletterCollectionNotice;
}

/** Toast copy profiles for the two bulletin lists. The wording is identical to what each list shipped. */
export const ARCHIVE_NEWSLETTER_COLLECTION_COPY: NewsletterCollectionCopy = {
  savedMessage: (record) => `Bulletin "${record.title}" saved successfully`,
  deletedMessage: (title) => `Bulletin "${title}" deleted`,
  deleteFailedMessage: 'Failed to delete bulletin',
  deleteRejectedMessage: () => 'Failed to delete bulletin',
};

export const ADMIN_NEWSLETTER_COLLECTION_COPY: NewsletterCollectionCopy = {
  deletedMessage: () => 'Bulletin deleted',
  deleteFailedMessage: 'Failed to delete bulletin',
  deleteRejectedMessage: (error) =>
    error instanceof Error ? error.message : 'Error deleting bulletin',
};

/** The shared copy profile for a bulletin surface. */
export function newsletterCollectionCopy(
  surface: NewsletterCollectionSurface
): NewsletterCollectionCopy {
  return surface === 'admin'
    ? ADMIN_NEWSLETTER_COLLECTION_COPY
    : ARCHIVE_NEWSLETTER_COLLECTION_COPY;
}

/**
 * Project a saved editor record back to the list row shape.
 *
 * The archive stores normalized public rows; the admin manager stores the
 * action-layer records directly, so its projection is the identity. Keeping
 * the choice here prevents a surface from defining its own identity seam.
 */
export function projectNewsletterCollectionRow<S extends NewsletterCollectionSurface>(
  record: CivicNewsletterRecord,
  surface: S
): NewsletterCollectionRowFor<S> {
  const projectors: {
    [K in NewsletterCollectionSurface]: (
      record: CivicNewsletterRecord
    ) => NewsletterCollectionRowFor<K>;
  } = {
    admin: (record) => record,
    archive: (record) => newsletterRowFromRecord(record),
  };
  return projectors[surface](record);
}

export type NewsletterCollectionDeleteOutcome =
  | { removed: true; message: string }
  | { removed: false; reason: 'failed' | 'rejected'; message: string };

/**
 * Map a resolved delete action to its notification outcome. The hook awaits
 * the injected action directly and calls this synchronously so state removal,
 * toast timing and callbacks stay identical to the pre-extraction hook.
 */
export function newsletterDeleteOutcome({
  result,
  title,
  copy,
}: {
  result: CivicActionResult;
  title: string;
  copy: NewsletterCollectionCopy;
}): NewsletterCollectionDeleteOutcome {
  if (!result.success) {
    return {
      removed: false,
      reason: 'failed',
      message: result.error || copy.deleteFailedMessage,
    };
  }
  return { removed: true, message: copy.deletedMessage(title) };
}

/** Map a rejected delete action to its notification outcome. */
export function newsletterDeleteRejectedOutcome({
  error,
  copy,
}: {
  error: unknown;
  copy: NewsletterCollectionCopy;
}): NewsletterCollectionDeleteOutcome {
  return { removed: false, reason: 'rejected', message: copy.deleteRejectedMessage(error) };
}

export type NewsletterCollectionViewState = 'loading' | 'archive' | 'filtered' | 'ready';

/**
 * Decide which result state a bulletin list renders.
 *
 * The archive gives its truly-empty archive precedence over a search filter;
 * the admin manager shows its filtered copy when an active search leaves no
 * rows, even when the collection is empty. Both rules are intentional and
 * preserved exactly. Loading stays admin-only.
 */
export function newsletterCollectionViewState({
  surface,
  loading = false,
  totalCount = 0,
  visibleCount,
  filtering = false,
}: {
  surface: NewsletterCollectionSurface;
  loading?: boolean;
  /** Required for the archive rule; the admin rule classifies by visible rows and filtering. */
  totalCount?: number;
  visibleCount: number;
  filtering?: boolean;
}): NewsletterCollectionViewState {
  if (loading) return 'loading';
  if (surface === 'archive') {
    if (totalCount === 0) return 'archive';
    return visibleCount === 0 ? 'filtered' : 'ready';
  }
  if (visibleCount === 0) return filtering ? 'filtered' : 'archive';
  return 'ready';
}
