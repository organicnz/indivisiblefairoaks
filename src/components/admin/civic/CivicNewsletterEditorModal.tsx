'use client';

import { AlertCircle, CalendarClock, Loader2, Redo2, Send, Undo2 } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DiscardChangesPrompt } from '@/components/admin/editorial/DiscardChangesPrompt';
import { DocumentSaveStatus } from '@/components/admin/editorial/DocumentSaveStatus';
import { DraftRecoveryNotice } from '@/components/admin/editorial/DraftRecoveryNotice';
import { EditorPreview } from '@/components/admin/editorial/EditorPreview';
import { LinkGateWarning } from '@/components/admin/editorial/LinkGateWarning';
import { useLinkGate } from '@/components/admin/editorial/useLinkGate';
import { NewsletterBasicsFields } from '@/components/admin/news/NewsletterBasicsFields';
import { NewsletterPublicationField } from '@/components/admin/news/NewsletterPublicationField';
import { NewsletterReaderFields } from '@/components/admin/news/NewsletterReaderFields';
import { NewsletterSortingField } from '@/components/admin/news/NewsletterSortingField';
import { NewsletterTopicsField } from '@/components/admin/news/NewsletterTopicsField';
import { NewsSummaryField } from '@/components/admin/news/NewsSummaryField';
import { useNewsletterEditor } from '@/components/admin/news/useNewsletterEditor';
import { useNewsletterSave } from '@/components/admin/news/useNewsletterSave';
import { Editor, useEditorHistoryShortcuts } from '@/components/editor';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import { NEWSLETTER_CARD_EXCERPT_LENGTH } from '@/lib/news-text';
import { NEWSLETTER_LIMITS } from '@/lib/newsletters';

interface CivicNewsletterEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  newsletter: CivicNewsletterRecord | null;
  /** The archive's active search, so the card preview matches the filtered public card. */
  previewQuery?: string;
  /** `previousSlug` lets the caller remove the old row when a bulletin is renamed. */
  onSaved: (saved: CivicNewsletterRecord, previousSlug: string | null) => void;
}

/**
 * The bulletin editor: one dialog over the draft and save hooks.
 *
 * `useNewsletterEditor` owns the document, its shared save session and the
 * derivation the preview reads; `useNewsletterSave` owns the two writes. What
 * is left here is chrome — the header, the field column, the live archive card
 * and the footer — plus the close guard, which is the one decision a dialog
 * makes that its contents do not.
 */
export function CivicNewsletterEditorModal({
  isOpen,
  onClose,
  newsletter,
  previewQuery,
  onSaved,
}: CivicNewsletterEditorModalProps) {
  const editor = useNewsletterEditor({ isOpen, newsletter });
  const { draft, session, previewTopics, scheduled, validationError, canSendTest } = editor;
  const { dirty, saving, error } = session;

  const [confirmingClose, setConfirmingClose] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const keepEditingRef = useRef<HTMLButtonElement>(null);

  const save = useNewsletterSave({
    isOpen,
    newsletter,
    editor,
    onSaved,
    onClose,
    titleRef,
  });
  const { sendingTest } = save;

  /*
   * Every bulletin save is a live claim. A blank publication time publishes
   * now; a future one publishes later, with no author present to fix a link.
   * The save is the only moment the author can act, so both are checked through
   * the same shared gate as the page editors. The test email is checked too:
   * it is the copy the list will receive, even though it reaches only the
   * signed-in admin.
   */
  const linkGate = useLinkGate({
    body: draft.body,
    slug: '',
    // The email prints these fields, so a deleted upload is a dead link the
    // body never anchors. The server runs the same check before it writes.
    attachments: [
      { url: draft.pdfUrl, label: 'PDF' },
      { url: draft.archiveUrl, label: 'Archive' },
    ],
  });
  // The write closures are rebuilt on every render; the gate may hold one for a
  // while, so they must read the newest one when the author overrides.
  const submitRef = useRef(save.submit);
  submitRef.current = save.submit;
  const sendTestRef = useRef(save.handleSendTest);
  sendTestRef.current = save.handleSendTest;
  const requestSave = useCallback(() => {
    if (linkGate.busy()) return;
    // The same schema that disables the button also names the field error. Check
    // it before the link gate, so an invalid URL is reported immediately and a
    // keyboard submit never runs a link check for a save that cannot happen.
    if (validationError) {
      session.setError(validationError);
      return;
    }
    void linkGate.request(
      'save',
      () => void submitRef.current(),
      () => void submitRef.current({ allowBrokenLinks: true })
    );
  }, [linkGate, session, validationError]);
  const requestSendTest = useCallback(() => {
    if (linkGate.busy() || linkGate.pending || !canSendTest) return;
    // Send test is a write of the same document: an invalid URL that disables
    // Save must not leave this second action enabled. The shared schema names
    // the error, and the field shows it inline.
    if (validationError) {
      session.setError(validationError);
      return;
    }
    void linkGate.request(
      'send',
      () => void sendTestRef.current(),
      () => void sendTestRef.current({ allowBrokenLinks: true })
    );
  }, [canSendTest, linkGate, session, validationError]);

  useEditorHistoryShortcuts({
    enabled: isOpen,
    onSave: requestSave,
    onUndo: editor.undo,
    onRedo: editor.redo,
  });

  // A new opening starts with no discard question. The draft and baseline reset
  // belongs to the editor hook; this is the dialog's own state only.
  // The row is the trigger, not a value the effect reads: opening a different
  // bulletin must clear a prompt the previous one left up.
  // biome-ignore lint/correctness/useExhaustiveDependencies: newsletter is the trigger; the effect deliberately reads no value.
  useEffect(() => {
    // A new opening is a new document. Drop a banner and held write from the
    // previous bulletin before the fields paint.
    linkGate.clear();
    if (isOpen) setConfirmingClose(false);
  }, [isOpen, newsletter, linkGate.clear]);

  useEffect(() => {
    if (confirmingClose) keepEditingRef.current?.focus();
  }, [confirmingClose]);

  // The button and the submit handler read the same server contract. There is
  // no second list of required fields here to drift from the action.
  const canSave = dirty && validationError === null;

  const requestClose = useCallback(() => {
    if (saving || sendingTest) return;
    if (save.justSaved.current || !dirty) {
      setConfirmingClose(false);
      onClose();
      return;
    }
    setConfirmingClose(true);
  }, [dirty, onClose, saving, sendingTest, save.justSaved]);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) requestClose();
      }}
    >
      <DialogContent
        className="flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-5xl flex-col gap-0 overflow-hidden border border-border bg-surface-card p-0 text-foreground"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          titleRef.current?.focus();
        }}
        onEscapeKeyDown={(event) => {
          if (saving || sendingTest) {
            event.preventDefault();
            return;
          }
          if (dirty) {
            event.preventDefault();
            setConfirmingClose(true);
          }
        }}
        onInteractOutside={(event) => {
          if (saving || sendingTest) {
            event.preventDefault();
            return;
          }
          if (dirty) {
            event.preventDefault();
            setConfirmingClose(true);
          }
        }}
      >
        <Editor.HistoryProvider
          canUndo={editor.canUndo}
          canRedo={editor.canRedo}
          onUndo={editor.undo}
          onRedo={editor.redo}
        >
          <DialogHeader className="shrink-0 border-b border-border bg-surface-muted/50 p-5 pr-16 sm:p-6 sm:pr-16">
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-primary-ink dark:text-primary-on-dark">
                <CalendarClock size={19} aria-hidden="true" />
              </div>
              <div>
                <DialogTitle className="font-display text-2xl tracking-[-0.03em]">
                  {newsletter ? 'Edit bulletin' : 'Add bulletin'}
                </DialogTitle>
                <DialogDescription className="mt-1 max-w-2xl text-xs leading-relaxed text-muted-foreground">
                  The public bulletin archive and issue reader. The full issue uses the same block
                  editor as pages and news posts, so headings, links, lists, images and calls to
                  action work on the public page; the email copy is reduced to plain text
                  automatically.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {confirmingClose ? (
            <DiscardChangesPrompt
              description="This bulletin has edits that have not been saved."
              onCancel={() => setConfirmingClose(false)}
              onDiscard={() => {
                setConfirmingClose(false);
                editor.discardRecovery();
                onClose();
              }}
              cancelRef={keepEditingRef}
            />
          ) : null}

          <form
            onSubmit={(event) => {
              event.preventDefault();
              requestSave();
            }}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                event.preventDefault();
                event.currentTarget.requestSubmit();
              }
            }}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_21rem]">
              <div className="space-y-5 p-5 sm:p-6">
                {editor.recovered ? (
                  <DraftRecoveryNotice
                    recovered={editor.recovered}
                    onAccept={editor.acceptRecovery}
                    onDiscard={editor.discardRecovery}
                  />
                ) : null}
                {error ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 border border-rose-300 bg-rose-50 p-3 text-xs leading-relaxed text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-100"
                  >
                    <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>{error}</span>
                  </div>
                ) : null}

                <NewsletterBasicsFields
                  title={draft.title}
                  slug={draft.slug}
                  dateLabel={draft.dateLabel}
                  titleInputRef={titleRef}
                  onTitleChange={editor.handleTitleChange}
                  onSlugChange={editor.handleSlugChange}
                  onDateLabelChange={(value) => editor.updateDraft({ dateLabel: value })}
                />

                <NewsSummaryField
                  id="civic-news-description"
                  label="Summary / overview"
                  value={draft.description}
                  onChange={(value) => editor.updateDraft({ description: value })}
                  maxGraphemes={NEWSLETTER_LIMITS.description}
                  cardLength={NEWSLETTER_CARD_EXCERPT_LENGTH}
                  rows={5}
                  required
                  placeholder="Summarize the priorities, actions, and decisions a reader should know about."
                  help={
                    <>
                      Plain text. This is the short summary shown on the archive card. Add the full
                      issue below so readers can open it here.
                    </>
                  }
                />

                <NewsletterReaderFields
                  body={draft.body}
                  pdfUrl={draft.pdfUrl}
                  archiveUrl={draft.archiveUrl}
                  documentRef={editor.documentRef}
                  onBodyChange={(value, intent) => editor.updateDraft({ body: value }, intent)}
                  onPdfUrlChange={(value) => editor.updateDraft({ pdfUrl: value })}
                  onArchiveUrlChange={(value) => editor.updateDraft({ archiveUrl: value })}
                />

                <NewsletterTopicsField
                  topics={draft.topics}
                  topicInput={editor.topicInput}
                  previewTopicCount={previewTopics.length}
                  onTopicInputChange={editor.setTopicInput}
                  onAddTopic={editor.addTopic}
                  onRemoveTopic={editor.removeTopic}
                />

                <NewsletterPublicationField
                  publishedAt={draft.publishedAt}
                  scheduled={scheduled}
                  onPublishedAtChange={(value) => editor.updateDraft({ publishedAt: value })}
                  onUseCurrentTime={editor.applyCurrentTime}
                />

                <NewsletterSortingField
                  sortOrder={draft.sortOrder}
                  onChange={(value) => editor.updateDraft({ sortOrder: value })}
                />
              </div>

              <EditorPreview
                input={{
                  previewKey: 'newsletter',
                  dateLabel: draft.dateLabel,
                  title: draft.title,
                  description: draft.description,
                  query: previewQuery,
                  body: draft.body,
                  pdfUrl: draft.pdfUrl,
                  archiveUrl: draft.archiveUrl,
                  topics: previewTopics,
                  scheduled,
                }}
              />
            </div>

            {linkGate.broken.length > 0 && (
              <div className="shrink-0 border-t border-border bg-surface-card px-5 py-3 sm:px-6">
                <LinkGateWarning
                  links={linkGate.broken}
                  intent={linkGate.intent}
                  onConfirm={linkGate.confirm}
                />
              </div>
            )}

            <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-surface-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <DocumentSaveStatus
                  dirty={dirty}
                  saving={saving || sendingTest}
                  savingLabel={sendingTest ? 'Sending test…' : 'Saving bulletin…'}
                  cleanLabel={newsletter ? 'All changes saved' : 'Ready to add'}
                />
                <span className="hidden font-mono text-[10px] sm:inline">
                  ⌘/Ctrl + Enter · ⌘/Ctrl + Z
                </span>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={editor.undo}
                  disabled={!editor.canUndo || saving || sendingTest}
                  aria-label="Undo last bulletin change"
                  title="Undo (⌘Z)"
                  className="inline-flex min-h-10 size-10 items-center justify-center rounded-sm border border-border text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Undo2 size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={editor.redo}
                  disabled={!editor.canRedo || saving || sendingTest}
                  aria-label="Redo last undone bulletin change"
                  title="Redo (⌘⇧Z)"
                  className="inline-flex min-h-10 size-10 items-center justify-center rounded-sm border border-border text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Redo2 size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={requestClose}
                  disabled={saving || sendingTest}
                  className="min-h-10 rounded-sm border border-border px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={requestSendTest}
                  disabled={
                    saving ||
                    sendingTest ||
                    linkGate.checking ||
                    linkGate.pending ||
                    !canSendTest ||
                    Boolean(validationError)
                  }
                  title="Send this draft only to your signed-in admin address"
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-sm border border-border px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sendingTest ? (
                    <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Send size={13} aria-hidden="true" />
                  )}
                  <span>Send test</span>
                </button>
                <button
                  type="submit"
                  disabled={saving || sendingTest || linkGate.checking || !canSave}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-white shadow-sm transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                  ) : null}
                  <span>
                    {saving
                      ? 'Saving…'
                      : newsletter
                        ? dirty
                          ? 'Save changes'
                          : 'Saved'
                        : 'Add bulletin'}
                  </span>
                </button>
              </div>
            </div>
          </form>
        </Editor.HistoryProvider>
      </DialogContent>
    </Dialog>
  );
}
