'use client';

import { useCallback, useEffect, useRef } from 'react';
import { toast } from 'sonner';
import {
  type DocumentSaveOutcome,
  type DocumentSession,
  EDITOR_AUTOSAVE_DELAY_MS,
  useAutosave,
} from '@/components/admin/editorial/useDocumentSession';
import type { EditorDocumentHandle } from '@/components/editor';
import { saveContent, setContentStatus } from '@/lib/actions/content';
import type { LinkOverrideOptions } from '@/lib/content-links';
import { type ContentEditorInitial, describeContentSaveValidation } from './content-editor-model';
import type { ContentEditorRouter } from './content-editor-router';
import type { EditorFields } from './editor-fields';

interface Params {
  initial: ContentEditorInitial;
  fields: EditorFields;
  documentRef: { current: EditorDocumentHandle | null };
  documentRevision: number;
  session: DocumentSession<EditorFields>;
  setStatus: (status: 'publish' | 'draft') => void;
  router: ContentEditorRouter;
  /**
   * A write is waiting on the author's link decision.
   *
   * The gate stops a save, but stopping the save does not make the document
   * clean — so without this the idle timer would write the same body a couple of
   * seconds later and the banner would claim "Not saved" about a page it had just
   * saved. Autosave is the one write with no one to ask, so it must be held, not
   * re-armed.
   */
  autosaveBlocked?: boolean;
}

/**
 * A save whose promise *rejected*, which is a different animal from a save that
 * returned `{ success: false }`.
 *
 * The returned failure is a handled branch: the action ran, answered, and every
 * call site already reports it. A rejection means the request never produced an
 * answer — a dropped connection, a session that expired mid-edit (`requireAdmin`
 * redirects), a proxy that closed the socket. The shared session catches it. The
 * wording does the work a status code cannot: it says the change is not saved,
 * says the text is still on screen, and says to copy it before reloading.
 */
function describeUnreachableSave(err: unknown): string {
  const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
  return (
    'Could not reach the server, so this change was not saved. Your text is still on ' +
    'screen — copy it before you reload. If this keeps happening, your session may have ' +
    `expired and you will need to sign in again.${detail}`
  );
}

/**
 * The content editor's write lifecycle: the row save, autosave, and the guarded
 * status change. The shared session owns dirty/saving/failure state; this hook
 * owns the content payload, its version precondition and the editor-specific
 * rules about an empty or transient document.
 */
export function useContentEditorSave({
  initial,
  fields,
  documentRef,
  documentRevision,
  session,
  setStatus,
  router,
  autosaveBlocked = false,
}: Params) {
  const { dirty, saving, activeSaveFailure, markSaved, runSave } = session;
  // A document that is still just the placeholder block has no content. Read
  // it once per render so the save guard and the autosave gate agree, and so
  // the callback depends on a boolean rather than a ref property.
  const isTransient = documentRef.current?.isTransient() ?? fields.body === '<p></p>';

  /**
   * The row version this document is based on, sent as a precondition on save.
   *
   * A ref, not state: it changes on every autosave and must not re-render the
   * editor, which would reset focus and fight the debounce in `BlockEditor`.
   *
   * A revision restore writes the row, so it adopts the version it re-reads.
   * Undo, redo and draft recovery deliberately do not: they only rearrange a
   * document already in hand.
   *
   * Re-seeded only when `initial.id` changes, i.e. a different page. Adopting
   * the prop on every render would defeat the guard: `router.refresh()` runs
   * after each save, so a colleague's newer timestamp would be adopted and the
   * next save would overwrite it having first agreed it was fine.
   */
  const expectedUpdatedAt = useRef<string | null>(initial.updatedAt ?? null);
  const expectedForId = useRef(initial.id);
  useEffect(() => {
    if (expectedForId.current === initial.id) return;
    expectedForId.current = initial.id;
    expectedUpdatedAt.current = initial.updatedAt ?? null;
  }, [initial.id, initial.updatedAt]);

  /**
   * The date the row is actually published under. It starts as the loaded
   * timestamp and is replaced by the server's value after every successful save.
   * Without that replacement, publishing a draft in this session would leave
   * `initial.publishedAt` null and the next save would re-stamp "now".
   */
  const publishedAtRef = useRef<string | null>(initial.publishedAt ?? null);
  useEffect(() => {
    publishedAtRef.current = initial.publishedAt ?? null;
  }, [initial.publishedAt]);

  const persist = useCallback(
    async (
      nextStatus: 'publish' | 'draft',
      options?: LinkOverrideOptions
    ): Promise<
      DocumentSaveOutcome<
        EditorFields,
        {
          data: { id: number; updatedAt: string | null; publishedAt: string | null };
          status: 'publish' | 'draft';
        }
      >
    > => {
      const payload = {
        id: initial.id,
        title: fields.title.trim(),
        slug: fields.slug,
        excerpt: fields.excerpt.trim() || null,
        type: fields.type,
        status: nextStatus,
        body: fields.body,
        featuredImage: fields.featuredImage.trim() || null,
        // Preserve the stored publication date on edits. Without it, saveContent
        // treats every published save as "publish now", so fixing a typo moves
        // the page back to the top of `/news`. The ref is updated from the
        // server response, which matters after a draft is published in-session.
        ...(initial.id && publishedAtRef.current ? { publishedAt: publishedAtRef.current } : {}),
        // Only claim a version for a row that exists. A new page has nothing to
        // be stale against, and sending `null` there would assert the row is
        // already there with no timestamp.
        ...(initial.id ? { expectedUpdatedAt: expectedUpdatedAt.current } : {}),
        metadata: {
          ...(fields.metaTitle.trim() ? { meta_title: fields.metaTitle.trim() } : {}),
          ...(fields.metaDescription.trim()
            ? { meta_description: fields.metaDescription.trim() }
            : {}),
        },
      };
      // Only pass the override when the author chose it. A trailing `undefined`
      // is a different call shape to every existing caller and every test that
      // pins the action's arguments.
      const result = options ? await saveContent(payload, options) : await saveContent(payload);
      if (result.success) {
        // Adopt the version the trigger just wrote, so the next autosave
        // compares against this save rather than against the one before it.
        if (initial.id) expectedUpdatedAt.current = result.data.updatedAt;
        publishedAtRef.current = result.data.publishedAt ?? publishedAtRef.current;
        // Snapshot the document *as it was written*, which includes the status
        // this save just set. `fields` is the render-time value, so its `status`
        // is the one from before the write — snapshotting it left `dirty` true
        // after a successful publish.
        return {
          ok: true,
          value: { data: result.data, status: nextStatus },
          savedDocument: { ...fields, status: nextStatus },
        };
      }
      return { ok: false, error: result.error };
    },
    [fields, initial.id]
  );

  const handleSave = useCallback(
    async (nextStatus?: 'publish' | 'draft', options?: LinkOverrideOptions) => {
      if (saving) return;

      // The shared session owns validation, the spinner, the error banner and
      // the promise rejection. A validation refusal never reaches the server,
      // so it gets the inline banner and not the failed-write toast.
      const result = await runSave({
        via: 'manual',
        document: fields,
        validate: () => describeContentSaveValidation(fields, isTransient),
        save: () => persist(nextStatus ?? fields.status, options),
        describeError: describeUnreachableSave,
      });
      if (!result.ok) {
        if (result.kind !== 'validation') toast.error(result.error);
        return;
      }

      setStatus(result.value.status);
      toast.success(result.value.status === 'publish' ? 'Published' : 'Draft saved');
      if (!initial.id) {
        router.replace(`/admin/content/${result.value.data.id}`);
      }
      router.refresh();
    },
    [fields, initial.id, isTransient, persist, router, runSave, saving, setStatus]
  );

  /**
   * Autosave, one debounced write behind the last edit.
   *
   * The delay matters as much as the write: the block editor emits a model
   * change per keystroke, and saving each one would mean a database write and a
   * new revision per character. Idle time is also the natural boundary — an
   * author who stopped typing has stopped changing their mind.
   *
   * It persists with the document's *current* status and never changes it. An
   * earlier version hardcoded `draft` here, which meant that editing a live
   * page and pausing for two seconds quietly took it offline — the worst
   * possible failure for a feature whose entire purpose is to be uneventful.
   * Taking a page down stays a deliberate act, named through `handleSetStatus`.
   */
  const autosave = useCallback(() => {
    void runSave({
      via: 'autosave',
      document: fields,
      save: () => persist(fields.status),
      describeError: describeUnreachableSave,
    });
  }, [fields, persist, runSave]);

  useAutosave({
    enabled:
      Boolean(initial.id) &&
      Boolean(fields.title.trim()) &&
      !isTransient &&
      dirty &&
      !activeSaveFailure &&
      !autosaveBlocked,
    delayMs: EDITOR_AUTOSAVE_DELAY_MS,
    snapshot: session.snapshot,
    revision: documentRevision,
    onSave: autosave,
  });

  /**
   * The one path that changes a page's publish state. Takes the target state
   * explicitly rather than toggling, because two controls name a state — the
   * Publish/Move-to-draft button and the Status select — and a control that
   * takes no argument can only serve one of them.
   *
   * Publishing is a claim about the document you are looking at.
   * `setContentStatus` writes `status` and `published_at` and nothing else, so
   * toggling it while edits were unsaved published the *last saved* version and
   * dropped the rest. When anything is unsaved, publish the whole document
   * through the same guarded path as Save and Cmd+S.
   */
  const handleSetStatus = useCallback(
    async (next: 'publish' | 'draft', options?: LinkOverrideOptions) => {
      if (!initial.id) {
        // An unsaved new page has no server row to flip, so hold the change in
        // local state and let Save carry it through.
        setStatus(next);
        return;
      }

      if (dirty) {
        await handleSave(next, options);
        return;
      }

      const result = options
        ? await setContentStatus(initial.id, next, options)
        : await setContentStatus(initial.id, next);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      // Adopt the date and version the status write just stored. Waiting for
      // the refresh would leave a window where the next save sees a stale null
      // date and re-stamps the page — or compares against the pre-toggle version
      // and refuses the author's own document.
      publishedAtRef.current = result.data.publishedAt ?? publishedAtRef.current;
      expectedUpdatedAt.current = result.data.updatedAt;
      setStatus(next);
      // Matches the document `persist` marks saved, deliberately. Two snapshots
      // of the same document that disagree on `status` is precisely what made a
      // publish report success and then claim it was unsaved.
      markSaved({ ...fields, status: next });
      toast.success(next === 'publish' ? 'Published' : 'Moved to drafts');
      router.refresh();
    },
    [dirty, fields, handleSave, initial.id, markSaved, router, setStatus]
  );

  return {
    handleSave,
    handleSetStatus,
    expectedUpdatedAt,
  };
}
