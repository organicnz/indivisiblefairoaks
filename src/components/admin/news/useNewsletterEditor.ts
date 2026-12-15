'use client';

import { type RefObject, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useAutoSlug } from '@/components/admin/editorial/useAutoSlug';
import {
  type DocumentSession,
  useDocumentSession,
} from '@/components/admin/editorial/useDocumentSession';
import { useDraftRecovery } from '@/components/admin/editorial/useDraftRecovery';
import { useEditorHistory } from '@/components/admin/editorial/useEditorHistory';
import type { EditorDocumentHandle } from '@/components/editor';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import { instantToPacificInput, pacificWallToInstant } from '@/lib/calendar-time';
import type { StoredDraft } from '@/lib/draft-recovery';
import { editorialBodyToEditorHtml } from '@/lib/editorial-body';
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

/** Local storage scope for a bulletin draft; new rows share one scope. */
export function newsletterRecoveryScope(slug: string | null | undefined): string {
  return slug ? `newsletter:${slug}` : 'newsletter:new';
}

export interface NewsletterEditor {
  draft: NewsletterDraft;
  /** The shared dirty/saved/failure state machine. */
  session: DocumentSession<NewsletterDraft>;
  /** Ref to the shared block document, for undo/recovery replacements. */
  documentRef: RefObject<EditorDocumentHandle | null>;
  /** Whether the bulletin's own history has a step to take in each direction. */
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  /** A local unsaved copy found for this bulletin, or null. */
  recovered: StoredDraft | null;
  /** Apply the recovered draft through history; never runs automatically. */
  acceptRecovery: () => void;
  /** Remove the recovered copy without applying it. */
  discardRecovery: () => void;
  /** Remove the stored local copy after a save or an explicit discard. */
  clearRecoveryDraft: () => void;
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
  updateDraft: (patch: Partial<NewsletterDraft>, intent?: string | null) => void;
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
  // One pristine draft defines the recovery baseline for the current opening.
  // It is recomputed for a new row or a fresh opening, not while the author
  // types, so an offer cannot compare against the edited draft.
  const openKey = isOpen ? (newsletter ? `row:${newsletter.slug}` : 'new') : 'closed';
  const serverDraft = useMemo(() => {
    const isNewOpening = openKey === 'new';
    return newsletter && !isNewOpening ? newsletterDraftFrom(newsletter) : newNewsletterDraft();
  }, [newsletter, openKey]);
  const serverSnapshot = useMemo(() => JSON.stringify(serverDraft), [serverDraft]);

  const [draft, setDraft] = useState<NewsletterDraft>(() => serverDraft);
  const session = useDocumentSession({ document: draft, warnBeforeUnload: isOpen });
  const { resetBaseline, setError } = session;
  const documentRef = useRef<EditorDocumentHandle>(null);

  const [topicInput, setTopicInput] = useState('');
  const { markTouched, resetTouched, deriveSlug } = useAutoSlug({
    initialTouched: Boolean(newsletter),
    slugify: slugifyNewsletter,
  });

  /** External replacement of the whole draft: undo, redo or recovery. */
  const applyDraft = useCallback(
    (next: NewsletterDraft) => {
      // The block document owns its blocks; a legacy plain-text body is
      // converted only for the DOM and the persisted draft keeps its snapshot
      // value so history targets compare byte-for-byte.
      documentRef.current?.replaceHtml(editorialBodyToEditorHtml(next.body));
      setDraft(next);
      setError(null);
    },
    [setError]
  );
  const restoreSnapshot = useCallback(
    (snapshot: string) => {
      try {
        const parsed = JSON.parse(snapshot) as Partial<NewsletterDraft>;
        if (
          !parsed ||
          typeof parsed !== 'object' ||
          typeof parsed.title !== 'string' ||
          typeof parsed.body !== 'string'
        ) {
          return false;
        }
        applyDraft(parsed as NewsletterDraft);
        return true;
      } catch {
        // A malformed snapshot leaves the draft on screen intact.
        return false;
      }
    },
    [applyDraft]
  );
  const {
    canUndo,
    canRedo,
    noteEdit,
    undo,
    redo,
    applyWithHistory,
    reset: resetHistory,
  } = useEditorHistory({
    snapshot: session.snapshot,
    restoreSnapshot,
    recordOnlyNoted: true,
  });

  /**
   * Load the row the dialog was opened for.
   *
   * Only when it opens. Re-running while it is open would wipe a half-written
   * bulletin whenever the parent re-rendered with the same row.
   */
  useEffect(() => {
    if (!isOpen) return;
    const next = serverDraft;
    setDraft(next);
    setTopicInput('');
    resetTouched(Boolean(newsletter));
    // The visible document and the saved baseline move together, or the dialog
    // opens already dirty against the row it is showing.
    resetBaseline(next);
    resetHistory();
  }, [isOpen, newsletter, resetTouched, resetBaseline, resetHistory, serverDraft]);

  const updateDraft = useCallback(
    (patch: Partial<NewsletterDraft>, intent?: string | null) => {
      const key = intent === undefined ? `type:${Object.keys(patch).sort().join(',')}` : intent;
      noteEdit(key);
      setDraft((previous) => ({ ...previous, ...patch }));
      // Any edit retires the last manual error; the next save reports its own.
      setError(null);
    },
    [noteEdit, setError]
  );

  const handleTitleChange = useCallback(
    (value: string) => {
      noteEdit('type:title');
      setDraft((previous) => ({
        ...previous,
        title: value,
        slug: deriveSlug(value, previous.slug),
      }));
      setError(null);
    },
    [deriveSlug, noteEdit, setError]
  );

  const handleSlugChange = useCallback(
    (value: string) => {
      markTouched();
      updateDraft({ slug: value }, 'type:slug');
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

    noteEdit(null);
    setDraft((previous) => ({ ...previous, topics: merged }));
    setTopicInput('');
    setError(null);
  }, [draft, noteEdit, topicInput, setError]);

  const removeTopic = useCallback(
    (topic: string) => {
      noteEdit(null);
      setDraft((previous) => ({
        ...previous,
        topics: previous.topics.filter((item) => item !== topic),
      }));
    },
    [noteEdit]
  );

  const applyCurrentTime = useCallback(() => {
    noteEdit(null);
    setDraft((previous) => ({
      ...previous,
      publishedAt: instantToPacificInput(new Date().toISOString()),
    }));
    setError(null);
  }, [noteEdit, setError]);

  const recoveryScope = newsletterRecoveryScope(newsletter?.slug);
  const {
    recovered,
    accept: acceptRecovery,
    discard: discardRecovery,
    clear: clearRecoveryDraft,
  } = useDraftRecovery({
    contentId: recoveryScope,
    enabled: isOpen,
    serverSnapshot,
    snapshot: session.snapshot,
    dirty: session.dirty,
    applySnapshot: applyWithHistory,
  });

  return {
    draft,
    session,
    documentRef,
    canUndo,
    canRedo,
    undo,
    redo,
    recovered,
    acceptRecovery,
    discardRecovery,
    clearRecoveryDraft,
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
