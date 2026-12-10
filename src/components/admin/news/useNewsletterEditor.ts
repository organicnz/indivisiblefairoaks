'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import { useAutoSlug } from '@/components/admin/editorial/useAutoSlug';
import {
  type DocumentSession,
  useDocumentSession,
} from '@/components/admin/editorial/useDocumentSession';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import { instantToPacificInput, pacificWallToInstant } from '@/lib/calendar-time';
import {
  NEWSLETTER_LIMITS,
  newsletterPublicationState,
  slugifyNewsletter,
} from '@/lib/newsletters';
import {
  mergedNewsletterTopics,
  type NewsletterDraft,
  newNewsletterDraft,
  newsletterDraftFrom,
  validateNewsletterDraft,
} from './newsletter-editor-model';

export interface NewsletterEditorOptions {
  isOpen: boolean;
  newsletter: CivicNewsletterRecord | null;
}

export interface NewsletterEditor {
  draft: NewsletterDraft;
  /** The shared dirty/saved/failure state machine. */
  session: DocumentSession<NewsletterDraft>;
  topicInput: string;
  setTopicInput: (value: string) => void;
  /** The stored chips plus whatever is typed but not committed yet. */
  previewTopics: string[];
  /** The publication instant in UTC, or null when the field is blank. */
  publishedAtInstant: string | null;
  /** A publication time in the future, so the archive card can say so. */
  scheduled: boolean;
  /** The one server contract, checked on the client. */
  validationError: string | null;
  /** Both fields that a test email needs, so the button and the guard agree. */
  canSendTest: boolean;
  updateDraft: (patch: Partial<NewsletterDraft>) => void;
  handleTitleChange: (value: string) => void;
  handleSlugChange: (value: string) => void;
  addTopic: () => void;
  removeTopic: (topic: string) => void;
  applyCurrentTime: () => void;
}

/**
 * The bulletin document and the fields around it.
 *
 * The modal used to hold the draft, the topic input, the slug flag, the
 * derived publication instant and five handlers that each remembered to clear
 * the session's error. The rule is one hook: the document, its shared save
 * session, and the derivation the preview and the save both read. The dialog
 * that remains is chrome.
 *
 * The same slug rule as the content editor runs through `useAutoSlug`; the
 * session is `useDocumentSession`, so "dirty" and "saved" mean exactly what
 * they mean on a page.
 */
export function useNewsletterEditor({
  isOpen,
  newsletter,
}: NewsletterEditorOptions): NewsletterEditor {
  const [draft, setDraft] = useState<NewsletterDraft>(() =>
    newsletter ? newsletterDraftFrom(newsletter) : newNewsletterDraft()
  );
  const session = useDocumentSession({ document: draft, warnBeforeUnload: isOpen });
  const { resetBaseline, setError } = session;

  const [topicInput, setTopicInput] = useState('');
  const { markTouched, resetTouched, deriveSlug } = useAutoSlug({
    initialTouched: Boolean(newsletter),
    slugify: slugifyNewsletter,
  });

  /**
   * Load the row the dialog was opened for.
   *
   * Only when it opens. Re-running while it is open would wipe a half-written
   * bulletin whenever the parent re-rendered with the same row.
   */
  const reset = useCallback(
    (row: CivicNewsletterRecord | null): NewsletterDraft => {
      const next = row ? newsletterDraftFrom(row) : newNewsletterDraft();
      setDraft(next);
      setTopicInput('');
      resetTouched(Boolean(row));
      return next;
    },
    [resetTouched]
  );

  useEffect(() => {
    if (!isOpen) return;
    const next = reset(newsletter);
    // The visible document and the saved baseline move together, or the dialog
    // opens already dirty against the row it is showing.
    resetBaseline(next);
  }, [isOpen, newsletter, reset, resetBaseline]);

  const updateDraft = useCallback(
    (patch: Partial<NewsletterDraft>) => {
      setDraft((previous) => ({ ...previous, ...patch }));
      // Any edit retires the last manual error; the next save reports its own.
      setError(null);
    },
    [setError]
  );

  const handleTitleChange = useCallback(
    (value: string) => {
      setDraft((previous) => ({
        ...previous,
        title: value,
        slug: deriveSlug(value, previous.slug),
      }));
      setError(null);
    },
    [deriveSlug, setError]
  );

  const handleSlugChange = useCallback(
    (value: string) => {
      markTouched();
      updateDraft({ slug: value });
    },
    [markTouched, updateDraft]
  );

  const previewTopics = useMemo(
    () => mergedNewsletterTopics(draft, topicInput),
    [draft, topicInput]
  );

  const publishedAtInstant = draft.publishedAt ? pacificWallToInstant(draft.publishedAt) : null;
  const validationError = useMemo(
    () => validateNewsletterDraft(draft, previewTopics, publishedAtInstant),
    [draft, previewTopics, publishedAtInstant]
  );

  const addTopic = useCallback(() => {
    if (!topicInput.trim()) return;

    // Parse the whole value before merging: pasting a comma-separated list used
    // to create one chip containing every topic. Normalization also makes the
    // duplicate check case-insensitive, so "Choir" and "choir" cannot both land.
    const merged = mergedNewsletterTopics(draft, topicInput);
    if (merged.length > NEWSLETTER_LIMITS.topics) {
      toast.error(`Use ${NEWSLETTER_LIMITS.topics} topics or fewer`);
      return;
    }

    setDraft((previous) => ({ ...previous, topics: merged }));
    setTopicInput('');
    setError(null);
  }, [draft, topicInput, setError]);

  const removeTopic = useCallback((topic: string) => {
    setDraft((previous) => ({
      ...previous,
      topics: previous.topics.filter((item) => item !== topic),
    }));
  }, []);

  const applyCurrentTime = useCallback(() => {
    setDraft((previous) => ({
      ...previous,
      publishedAt: instantToPacificInput(new Date().toISOString()),
    }));
    setError(null);
  }, [setError]);

  return {
    draft,
    session,
    topicInput,
    setTopicInput,
    previewTopics,
    publishedAtInstant,
    scheduled: publishedAtInstant
      ? newsletterPublicationState(publishedAtInstant) === 'scheduled'
      : false,
    validationError,
    canSendTest:
      Boolean(draft.title.trim()) &&
      Boolean(draft.dateLabel.trim()) &&
      Boolean(draft.description.trim()),
    updateDraft,
    handleTitleChange,
    handleSlugChange,
    addTopic,
    removeTopic,
    applyCurrentTime,
  };
}
