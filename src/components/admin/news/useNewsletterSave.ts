'use client';

import { type FormEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { type CivicNewsletterRecord, saveCivicNewsletter } from '@/lib/actions/civic';
import { sendCivicNewsletterTest } from '@/lib/actions/civic-newsletter-broadcast';
import type { LinkOverrideOptions } from '@/lib/content-links';
import {
  parseNewsletterDraft,
  savedNewsletterDraft,
  validateNewsletterDraft,
} from './newsletter-editor-model';
import type { NewsletterEditor } from './useNewsletterEditor';

const READ_BACK_FAILURE =
  'The bulletin was saved, but its record could not be read. Refresh to confirm.';

export interface NewsletterSaveOptions {
  isOpen: boolean;
  newsletter: CivicNewsletterRecord | null;
  editor: Pick<
    NewsletterEditor,
    'draft' | 'previewTopics' | 'publishedAtInstant' | 'session' | 'clearRecoveryDraft'
  >;
  onSaved: (saved: CivicNewsletterRecord, previousSlug: string | null) => void;
  onClose: () => void;
  /** Focused when validation refuses an empty title. */
  titleRef: RefObject<HTMLInputElement | null>;
}

export interface NewsletterSave {
  /**
   * The write, with no form event. The modal gates it through the shared link
   * gate, so the gate can hold the write while the banner is up.
   */
  submit: (options?: LinkOverrideOptions) => Promise<void>;
  handleSubmit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
  handleSendTest: (options?: LinkOverrideOptions) => Promise<void>;
  sendingTest: boolean;
  /**
   * True from a successful write until the dialog unmounts.
   *
   * The close handler reads this, because the dialog can ask to close while the
   * session still reports the pre-save document for one render.
   */
  justSaved: RefObject<boolean>;
}

/**
 * The two writes the editor owns: save, and send a test to the signed-in admin.
 *
 * Both go through the shared session, so the spinner, the failure banner and
 * the saved baseline are the same as every other document surface. The modal
 * gates both through the shared link check; the subscriber send lives in
 * `NewsletterBroadcastDialog` and runs the same check before it leaves.
 */
export function useNewsletterSave({
  isOpen,
  newsletter,
  editor,
  onSaved,
  onClose,
  titleRef,
}: NewsletterSaveOptions): NewsletterSave {
  const { draft, previewTopics, publishedAtInstant, session, clearRecoveryDraft } = editor;
  const [sendingTest, setSendingTest] = useState(false);
  const justSaved = useRef(false);

  // A dialog that reopens — or opens a different row — is a new send, and a
  // completion from the previous opening must not disable the new one. The row
  // is the trigger, not a value the effect reads, so it keeps the same key the
  // editor hook resets on.
  // biome-ignore lint/correctness/useExhaustiveDependencies: newsletter is the trigger; the effect deliberately reads no value.
  useEffect(() => {
    if (!isOpen) return;
    setSendingTest(false);
    justSaved.current = false;
  }, [isOpen, newsletter]);

  const submit = useCallback(
    async (options?: LinkOverrideOptions) => {
      if (session.saving || sendingTest) return;

      const topics = previewTopics;
      const publishedAt = publishedAtInstant;

      const result = await session.runSave({
        via: 'manual',
        document: draft,
        // The shared session asks the shared newsletter contract before it sets
        // the spinner or calls the action. The same rule drives `canSave`.
        validate: () => validateNewsletterDraft(draft, topics, publishedAt),
        describeError: () =>
          'The bulletin was not saved. Your text is still on screen; copy it before reloading.',
        save: async () => {
          const payload = parseNewsletterDraft(draft, topics, publishedAt, newsletter?.slug);
          // Keep the ordinary save a one-argument call; the override is present
          // only when the author chooses Save anyway.
          const saved = options
            ? await saveCivicNewsletter(payload, options)
            : await saveCivicNewsletter(payload);

          if (!saved.success) return { ok: false, error: saved.error };
          if (!saved.data) {
            return { ok: false, error: READ_BACK_FAILURE };
          }
          return {
            ok: true,
            value: saved.data,
            // The write trims the body and URLs. Marking the untrimmed draft as
            // saved would leave the dialog dirty after a successful write.
            savedDocument: savedNewsletterDraft(draft, payload),
          };
        },
      });

      if (!result.ok) {
        if (result.kind === 'validation') {
          if (!draft.title.trim()) titleRef.current?.focus();
          return;
        }
        // The read-back failure is already shown in the banner. It is not a save
        // failure, so it must not get the save-error toast.
        if (result.error !== READ_BACK_FAILURE) {
          toast.error(result.error || 'Failed to save bulletin');
        }
        return;
      }

      justSaved.current = true;
      clearRecoveryDraft();
      toast.success(newsletter ? 'Bulletin updated' : 'Bulletin added');
      onSaved(result.value, newsletter?.slug ?? null);
      onClose();
    },
    [
      session,
      sendingTest,
      previewTopics,
      publishedAtInstant,
      draft,
      newsletter,
      onSaved,
      onClose,
      titleRef,
      clearRecoveryDraft,
    ]
  );

  const handleSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      await submit();
    },
    [submit]
  );

  const handleSendTest = useCallback(
    async (options?: LinkOverrideOptions) => {
      if (session.saving || sendingTest) return;

      const title = draft.title.trim();
      const dateLabel = draft.dateLabel.trim();
      const description = draft.description.trim();
      if (!title || !dateLabel || !description) {
        session.setError('Add a title, issue label, and summary before sending a test.');
        return;
      }

      setSendingTest(true);
      session.setError(null);
      try {
        const input = {
          title,
          dateLabel,
          description,
          body: draft.body.trim(),
          pdfUrl: draft.pdfUrl.trim() || null,
          archiveUrl: draft.archiveUrl.trim() || null,
          slug: draft.slug.trim() || undefined,
        };
        // Omit the override argument on a normal send; it is deliberate only
        // when the author chooses Send anyway.
        const result = options
          ? await sendCivicNewsletterTest(input, options)
          : await sendCivicNewsletterTest(input);
        if (!result.success) {
          session.setError(result.error ?? 'The test email could not be sent.');
          toast.error(result.error ?? 'The test email could not be sent.');
          return;
        }
        toast.success(
          `Test sent to ${result.testRecipient ?? 'your admin address'}. The draft was not saved.`
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : 'The test email could not be sent.';
        session.setError(message);
        toast.error(message);
      } finally {
        setSendingTest(false);
      }
    },
    [session, sendingTest, draft]
  );

  return { submit, handleSubmit, handleSendTest, sendingTest, justSaved };
}
