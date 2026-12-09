'use client';

import { AlertCircle, RotateCcw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { BlockDocumentEditor } from '@/components/admin/editorial/BlockDocumentEditor';
import { EditorialPanel, EditorialPanelHeading } from '@/components/admin/editorial/EditorialPanel';
import {
  type DocumentSaveOutcome,
  EDITOR_AUTOSAVE_DELAY_MS,
  useAutosave,
  useDocumentSession,
} from '@/components/admin/editorial/useDocumentSession';
import {
  EDITOR_DRAFT_WRITE_DELAY_MS,
  useDraftRecovery,
} from '@/components/admin/editorial/useDraftRecovery';
import { useEditorHistory } from '@/components/admin/editorial/useEditorHistory';
import {
  canonicalDocumentHtml,
  type EditorDocumentChange,
  type EditorDocumentHandle,
} from '@/components/editor';
import {
  type ContentRevision,
  deleteContent,
  duplicateContent,
  getContentForEdit,
  getContentRevisions,
  restoreContentRevision,
  saveContent,
  setContentStatus,
} from '@/lib/actions/content';
import { type ContentType, contentComposeHref, readingStats, slugifyTitle } from '@/lib/content';
import { htmlToExcerpt } from '@/lib/sanitize';
import { isStaleConflict } from '@/lib/visual-edit/conflict';
import { ContentEditorHeader } from './ContentEditorHeader';
import { ContentEditorSettingsPanel } from './ContentEditorSettingsPanel';
import { ContentPreview } from './ContentPreview';
import type { EditorFields } from './editor-fields';
import { RevisionsPanel } from './RevisionsPanel';

export interface ContentEditorInitial {
  id?: number;
  title: string;
  slug: string;
  excerpt: string | null;
  type: string;
  status: string;
  body: string | null;
  featuredImage: string | null;
  publishedAt: string | null;
  /**
   * Row creation time, which is what the public page prints as "Published".
   * Distinct from `publishedAt`, and null-checked rather than defaulted because
   * a preview showing the wrong date is worse than one showing none.
   */
  createdAt?: string | null;
  /**
   * The row's `updated_at` as loaded, used as a precondition on every write.
   *
   * Two organizers editing one page is routine for a volunteer group, and
   * last-write-wins discards a colleague's afternoon with no signal. Sending
   * this back on save turns that into a refusal the author can act on.
   */
  updatedAt?: string | null;
  metadata?: Record<string, string> | null;
}

interface Props {
  initial: ContentEditorInitial;
  /** Rendered on the server so the search preview has no hydration mismatch. */
  siteHost: string;
}

/**
 * A save whose promise *rejected*, which is a different animal from a save that
 * returned `{ success: false }`.
 *
 * The returned failure is a handled branch: the action ran, answered, and every
 * call site already reports it. A rejection means the request never produced an
 * answer — a dropped connection, a session that expired mid-edit (`requireAdmin`
 * redirects), a proxy that closed the socket. Nothing reported those: `handleSave`
 * awaited `persist` with nothing around it, so `setSaving(false)` never ran, the
 * Save button stayed `disabled` and its spinner kept turning until the page was
 * reloaded — and reloading is what throws the afternoon away. The admin's only
 * route forward was the one action guaranteed to lose their work.
 *
 * So the wording does the work a status code cannot: it says the change is not
 * saved, says the text is still on screen, and says to copy it before reloading.
 * A volunteer who reads that knows what to do; one reading "Failed to fetch" does
 * not.
 */
function describeUnreachableSave(err: unknown): string {
  const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
  return (
    'Could not reach the server, so this change was not saved. Your text is still on ' +
    'screen — copy it before you reload. If this keeps happening, your session may have ' +
    `expired and you will need to sign in again.${detail}`
  );
}

function snapshotOf(fields: EditorFields): string {
  return JSON.stringify(fields);
}

function fieldsFromRow(row: {
  title: string;
  slug: string;
  excerpt: string | null;
  type: string | null;
  status: string | null;
  featured_image: string | null;
  body: string | null;
  metadata?: Record<string, string> | null;
}): EditorFields {
  return {
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt ?? '',
    type: (row.type as ContentType) ?? 'page',
    status: row.status === 'publish' ? 'publish' : 'draft',
    featuredImage: row.featured_image ?? '',
    body: row.body ?? '',
    metaTitle: row.metadata?.meta_title ?? '',
    metaDescription: row.metadata?.meta_description ?? '',
  };
}

export function ContentEditor({ initial, siteHost }: Props) {
  const router = useRouter();

  const [title, setTitle] = useState(initial.title);
  const [slug, setSlug] = useState(initial.slug);
  // A slug is only auto-derived while the author has not taken it over. An
  // existing page starts "touched" so saving never renames a live URL by
  // accident, however the title is edited afterwards.
  const [slugTouched, setSlugTouched] = useState(Boolean(initial.id));
  const [excerpt, setExcerpt] = useState(initial.excerpt ?? '');
  const [type, setType] = useState<ContentType>((initial.type as ContentType) ?? 'page');
  const [status, setStatus] = useState<'publish' | 'draft'>(
    initial.status === 'publish' ? 'publish' : 'draft'
  );
  const [featuredImage, setFeaturedImage] = useState(initial.featuredImage ?? '');
  const [metaTitle, setMetaTitle] = useState(initial.metadata?.meta_title ?? '');
  const [metaDescription, setMetaDescription] = useState(initial.metadata?.meta_description ?? '');
  const [body, setBody] = useState(() => canonicalDocumentHtml(initial.body ?? ''));
  const documentRef = useRef<EditorDocumentHandle>(null);
  /**
   * A block-model change counter, separate from `body`.
   *
   * The autosave effect must restart when the author reorders or converts a
   * block even in the rare case where the serialized HTML is byte-identical;
   * the old `blocks` dependency did that implicitly. `body` alone cannot, so the
   * document increments this on every committed change.
   */
  const [documentRevision, setDocumentRevision] = useState(0);
  /*
   * The row card's way into the composer. Null for a page that has never been
   * saved, where `/compose/0` would be a route to nothing; the card says to
   * save first instead.
   */
  const composeHref = initial.id ? contentComposeHref({ id: initial.id, slug }) : null;

  const [revisions, setRevisions] = useState<ContentRevision[]>([]);
  const [showRevisions, setShowRevisions] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  // `body` is the persisted document, not a second copy of the block model.
  // Editor.Document owns the blocks and is the only writer of this string, so
  // the save path and the preview cannot drift from what the editor contains.
  const stats = useMemo(() => readingStats(body), [body]);
  const derivedExcerpt = useMemo(() => htmlToExcerpt(body, 155), [body]);

  // Unsaved-changes state is *derived* by comparing the document against the
  // last known persisted state, rather than flipped to true by an effect. A flag
  // set on every keystroke has to be reset on every save, and any path that
  // forgets — a failed request, a restore, a server-side status change — leaves
  // the editor claiming unsaved work that is already stored.
  const fields = useMemo<EditorFields>(
    () => ({ title, slug, excerpt, type, status, featuredImage, body, metaTitle, metaDescription }),
    [body, excerpt, featuredImage, metaDescription, metaTitle, slug, status, title, type]
  );
  const snapshot = useMemo(() => snapshotOf(fields), [fields]);
  const session = useDocumentSession({ snapshot });
  const { dirty, saving, error, setError, saveState, activeSaveFailure, markSaved, runSave } =
    session;

  /**
   * External replacement of the whole document: undo, redo, draft recovery or a
   * revision restore. The document owns the blocks; `body` is the canonical
   * string the rest of this component snapshots and saves.
   */
  const replaceDocument = useCallback((html: string) => {
    setBody(documentRef.current?.replaceHtml(html) ?? canonicalDocumentHtml(html));
    setDocumentRevision((revision) => revision + 1);
  }, []);

  const applySnapshot = useCallback(
    (value: string) => {
      const fields = JSON.parse(value) as EditorFields;
      setTitle(fields.title);
      setSlug(fields.slug);
      setExcerpt(fields.excerpt);
      setType(fields.type);
      setStatus(fields.status);
      setFeaturedImage(fields.featuredImage);
      setMetaTitle(fields.metaTitle);
      setMetaDescription(fields.metaDescription);
      replaceDocument(fields.body);
    },
    [replaceDocument]
  );

  const editorHistory = useEditorHistory({ snapshot, restoreSnapshot: applySnapshot });
  const { noteEdit, undo: handleUndo, redo: handleRedo, applyWithHistory } = editorHistory;

  const {
    recovered,
    accept: acceptRecovery,
    discard: discardRecovery,
  } = useDraftRecovery({
    contentId: initial.id,
    serverSnapshot: snapshot,
    snapshot,
    dirty,
    applySnapshot: applyWithHistory,
    writeDelayMs: EDITOR_DRAFT_WRITE_DELAY_MS,
  });

  const staleSaveConflict = isStaleConflict(activeSaveFailure?.message);
  const saveFailureLabel = activeSaveFailure?.via === 'manual' ? 'Save failed' : 'Autosave failed';

  const handleSaveRef = useRef<() => void>(() => {});
  const undoRef = useRef<() => void>(() => {});
  const redoRef = useRef<() => void>(() => {});

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey;
      if (!meta) return;

      // Cmd/Ctrl+S: the browser's "save the page" dialog is never what an author
      // means inside an editor.
      if (event.key.toLowerCase() === 's') {
        event.preventDefault();
        handleSaveRef.current();
        return;
      }

      // Undo/redo are intercepted rather than left to the browser. Inside a
      // contenteditable the native version walks the DOM's own edit history,
      // which knows nothing about the block model — it would undo a character
      // the model no longer has, and silently disagree with what is on screen.
      if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redoRef.current();
        else undoRef.current();
        return;
      }
      // Cmd+Y is the Windows spelling of redo; both are expected to work.
      if (event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redoRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  /**
   * The one path a block edit takes into the document, so the intent for undo
   * is captured at the same moment the model changes. The document serializes
   * the next block list; this component only keeps the persisted string.
   */
  const handleDocumentChange = useCallback(
    ({ html, intent }: EditorDocumentChange) => {
      noteEdit(intent);
      setBody(html);
      setDocumentRevision((revision) => revision + 1);
    },
    [noteEdit]
  );

  const onTitleChange = useCallback(
    (value: string) => {
      noteEdit('type:title');
      setTitle(value);
      if (!slugTouched) setSlug(slugifyTitle(value));
    },
    [noteEdit, slugTouched]
  );

  /**
   * The one write path. Both the Save button and autosave go through it, so they
   * cannot diverge in what they persist or in how they report failure.
   */
  /**
   * The row version this document is based on, sent as a precondition on save.
   *
   * A ref, not state: it changes on every autosave and must not re-render the
   * editor, which would reset focus and fight the debounce in `BlockEditor`.
   *
   * A revision restore writes the row, so it adopts the version it re-reads —
   * see the restore handler. Undo, redo and draft recovery deliberately do not:
   * they only rearrange a document already in hand.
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
      nextStatus: 'publish' | 'draft'
    ): Promise<
      DocumentSaveOutcome<{
        data: { id: number; updatedAt: string | null; publishedAt: string | null };
        status: 'publish' | 'draft';
      }>
    > => {
      const result = await saveContent({
        id: initial.id,
        title: title.trim(),
        slug,
        excerpt: excerpt.trim() || null,
        type,
        status: nextStatus,
        body,
        featuredImage: featuredImage.trim() || null,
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
          ...(metaTitle.trim() ? { meta_title: metaTitle.trim() } : {}),
          ...(metaDescription.trim() ? { meta_description: metaDescription.trim() } : {}),
        },
      });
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
          savedSnapshot: snapshotOf({ ...fields, status: nextStatus }),
        };
      }
      return { ok: false, error: result.error };
    },
    [
      body,
      excerpt,
      featuredImage,
      fields,
      initial.id,
      metaDescription,
      metaTitle,
      slug,
      title,
      type,
    ]
  );

  const handleSave = useCallback(
    async (nextStatus?: 'publish' | 'draft') => {
      if (saving) return;
      if (!title.trim()) {
        setError('Give the page a title before saving.');
        return;
      }
      // A document that is still just the placeholder block has no content.
      // Writing it would create a live, empty page, so say so instead.
      if (documentRef.current?.isTransient() ?? body === '<p></p>') {
        setError('Add some content before saving.');
        return;
      }

      // The shared session owns the spinner, the error banner and the promise
      // rejection. It marks the snapshot only after the server confirms the
      // write, so a failed save keeps the document dirty.
      const result = await runSave({
        via: 'manual',
        snapshot,
        save: () => persist(nextStatus ?? status),
        describeError: describeUnreachableSave,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setStatus(result.value.status);
      toast.success(result.value.status === 'publish' ? 'Published' : 'Draft saved');
      if (!initial.id) {
        router.replace(`/admin/content/${result.value.data.id}`);
      }
      router.refresh();
    },
    [body, initial.id, persist, router, runSave, saving, setError, snapshot, status, title]
  );

  // Cmd+S reaches the same guarded path as the button.
  useEffect(() => {
    handleSaveRef.current = () => {
      void handleSave();
    };
  }, [handleSave]);

  useEffect(() => {
    undoRef.current = handleUndo;
    redoRef.current = handleRedo;
  }, [handleRedo, handleUndo]);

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
   * Taking a page down stays a deliberate act, named through
   * `handleSetStatus` — the Publish button or the Status select, which is why
   * that function takes the target state instead of toggling it.
   */
  const autosave = useCallback(() => {
    void runSave({
      via: 'autosave',
      snapshot,
      save: () => persist(status),
      describeError: describeUnreachableSave,
    });
  }, [persist, runSave, snapshot, status]);

  useAutosave({
    enabled:
      Boolean(initial.id) &&
      Boolean(title.trim()) &&
      !(documentRef.current?.isTransient() ?? body === '<p></p>') &&
      dirty &&
      !activeSaveFailure,
    delayMs: EDITOR_AUTOSAVE_DELAY_MS,
    snapshot,
    revision: documentRevision,
    onSave: autosave,
  });

  const handleDelete = useCallback(async () => {
    if (!initial.id) return;
    // No confirm() here: the ConfirmAction below only calls this from its
    // inline confirm step, which already named the page and the consequence.
    try {
      const result = await deleteContent(initial.id);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success('Page deleted');
      router.push('/admin/content');
      router.refresh();
    } catch {
      // ConfirmAction does not await its callback, so a rejected server action
      // became an unhandled rejection with the page still sitting there and no
      // message explaining why.
      toast.error('Page could not be deleted');
    }
  }, [initial.id, router]);

  const handleDuplicate = useCallback(async () => {
    if (!initial.id) return;
    const result = await duplicateContent(initial.id);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success('Duplicated as a draft');
    router.push(`/admin/content/${result.data.id}`);
    router.refresh();
  }, [initial.id, router]);

  /**
   * The one path that changes a page's publish state. Takes the target state
   * explicitly rather than toggling, because there are now two controls that
   * name a state — the Publish/Move-to-draft button and the Status select — and
   * a control that takes no argument can only serve one of them.
   *
   * It previously existed only as `handleToggleStatus()`, computing `next` from
   * the current status. The select could not call it, so it called `setStatus`
   * directly instead, which is local state: `status` is part of `fields`, so
   * `dirty` flipped and the autosave effect fired `persist(status)` 2.5s later —
   * publishing a live page, or taking one down, from a dropdown. That is the
   * exact failure the comment below was written to prevent, reintroduced
   * through the door the toggle signature closed.
   */
  const handleSetStatus = useCallback(
    async (next: 'publish' | 'draft') => {
      if (!initial.id) {
        // An unsaved new page has no server row to flip, so hold the change in
        // local state and let Save carry it through.
        setStatus(next);
        return;
      }

      // Publishing is a claim about the document you are looking at.
      //
      // `setContentStatus` writes `status` and `published_at` and nothing else, so
      // toggling it while edits were unsaved published the *last saved* version
      // and dropped the rest. It then called `setSavedSnapshot` over the whole
      // field set, which marked the editor clean — so the autosave effect
      // short-circuited on `if (!dirty) return`, `beforeunload` stopped warning,
      // and the indicator read "All changes saved". A publish that discards an
      // afternoon of writing and reports success is the worst failure this editor
      // can produce, and it was the default outcome of the button most likely to
      // be pressed at the end of a writing session.
      //
      // When anything is unsaved, publish the whole document instead. That is the
      // same guarded path the Save button and Cmd+S already use, so the title and
      // body rules apply here too.
      if (dirty) {
        await handleSave(next);
        return;
      }

      const result = await setContentStatus(initial.id, next);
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
      // Matches the snapshot `persist` takes, deliberately. Two snapshots of the
      // same document that disagree on `status` is precisely what made a publish
      // report success and then claim it was unsaved.
      markSaved(snapshotOf({ ...fields, status: next }));
      toast.success(next === 'publish' ? 'Published' : 'Moved to drafts');
      router.refresh();
    },
    [dirty, fields, handleSave, initial.id, markSaved, router]
  );

  const loadRevisions = useCallback(async () => {
    if (!initial.id) return;
    const result = await getContentRevisions(initial.id);
    if (result.success) setRevisions(result.data.revisions);
    else toast.error(result.error);
  }, [initial.id]);

  const handleRestore = useCallback(
    async (revisionId: number) => {
      if (!initial.id) return;
      // No confirm() here: the panel only calls this from its inline confirm
      // step, which already showed what the restore will change. A native
      // dialog would be a second, blinder question on top of an informed one —
      // and it cannot be automated, so the restore path would go untested.
      const result = await restoreContentRevision(initial.id, revisionId);
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      // Re-read rather than patching local state: a restore writes title, slug
      // and body together, and the editor has to reflect all of it.
      const reloaded = await getContentForEdit(initial.id);
      if (reloaded) {
        // A restore writes the row, so its version moved. Without adopting it
        // here the very next autosave would compare against a timestamp the
        // restore itself invalidated and refuse the author's own document.
        // `applySnapshot` is deliberately *not* consulted: undo, redo and draft
        // recovery only rearrange a document already in hand and leave the row
        // untouched, so their precondition must not move.
        expectedUpdatedAt.current = reloaded.updated_at ?? null;
        setTitle(reloaded.title);
        setSlug(reloaded.slug);
        setExcerpt(reloaded.excerpt ?? '');
        setType((reloaded.type as ContentType) ?? 'page');
        setStatus(reloaded.status === 'publish' ? 'publish' : 'draft');
        setFeaturedImage(reloaded.featured_image ?? '');
        setMetaTitle((reloaded.metadata as Record<string, string> | null)?.meta_title ?? '');
        setMetaDescription(
          (reloaded.metadata as Record<string, string> | null)?.meta_description ?? ''
        );
        replaceDocument(reloaded.body ?? '');
      }
      const history = await getContentRevisions(initial.id);
      if (history.success) setRevisions(history.data.revisions);
      if (reloaded) {
        const row = {
          ...reloaded,
          metadata: reloaded.metadata as Record<string, string> | null,
        };
        markSaved(snapshotOf(fieldsFromRow(row)));
      }
      toast.success('Version restored');
      router.refresh();
    },
    [initial.id, markSaved, replaceDocument, router]
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <ContentEditorHeader
        title={title}
        initialId={initial.id}
        slug={slug}
        status={status}
        saveState={saveState}
        dirty={dirty}
        saveFailureLabel={activeSaveFailure ? saveFailureLabel : null}
        canUndo={editorHistory.canUndo}
        canRedo={editorHistory.canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSetStatus={(next) => void handleSetStatus(next)}
        onDuplicate={() => void handleDuplicate()}
        showRevisions={showRevisions}
        onToggleRevisions={() => setShowRevisions((v) => !v)}
        onPreview={() => setShowPreview(true)}
        onDelete={() => void handleDelete()}
        onSave={() => void handleSave()}
        saving={saving}
      />

      {error && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-accent-red bg-rose-50 px-4 py-3 text-sm font-medium text-accent-red"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {/*
        A failed autosave is the one state a small indicator cannot carry on its
        own: the reason matters (a slug clash is the author's to fix, a
        transient database error is not), and it stays on screen until the
        document changes.
      */}
      {/*
        A recovered draft is never applied on its own. The author may have
        returned to fix something on purpose, and silently replacing the page
        they came back to is how an editor loses trust once.
      */}
      {recovered && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-primary bg-blue-50 px-4 py-3"
        >
          <RotateCcw
            size={16}
            className="shrink-0 text-primary dark:text-primary-on-dark"
            aria-hidden="true"
          />
          <p className="min-w-0 flex-1 text-sm font-medium text-foreground">
            Unsaved changes from{' '}
            {new Date(recovered.savedAt).toLocaleString('en-US', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}{' '}
            were found in this browser.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={discardRecovery}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-surface-card focus-visible:ring-2 focus-visible:ring-primary"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={acceptRecovery}
              className="rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-primary-dark focus-visible:ring-2 focus-visible:ring-primary"
            >
              Restore them
            </button>
          </div>
        </div>
      )}

      {activeSaveFailure && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-3 rounded-xl border border-accent-red bg-rose-50 px-4 py-3"
        >
          <AlertCircle size={16} className="shrink-0 text-accent-red" aria-hidden="true" />
          <p className="min-w-0 flex-1 text-sm font-medium text-accent-red">
            {staleSaveConflict
              ? 'Another editor saved this page after you opened it. Retrying from here would fail against the same outdated version, so copy your unsaved text first, then reload to see their version and reapply your changes.'
              : `${saveFailureLabel}: ${activeSaveFailure.message}`}
          </p>
          {staleSaveConflict ? (
            // No dismiss, and no retry. The document underneath has moved, so any
            // write from here fails against the same stale version until it does,
            // and a dismiss only re-arms that failure for the next idle timer. The
            // only way forward is the reload.
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg border border-accent-red px-3 py-1.5 text-xs font-bold text-accent-red transition-colors hover:bg-surface-card focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
            >
              Reload onto their version
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={saving}
              className="rounded-lg border border-accent-red px-3 py-1.5 text-xs font-bold text-accent-red transition-colors hover:bg-surface-card focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {showRevisions && initial.id && (
        <RevisionsPanel
          revisions={revisions}
          current={fields}
          onLoad={loadRevisions}
          onRestore={handleRestore}
        />
      )}

      {showPreview && (
        <ContentPreview
          title={title}
          body={body}
          type={type}
          featuredImage={featuredImage}
          createdAt={initial.createdAt ?? null}
          onClose={() => setShowPreview(false)}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="space-y-4">
          <EditorialPanel>
            <label
              htmlFor="content-title"
              className="block text-xs font-bold uppercase tracking-wider text-muted-foreground"
            >
              Title
            </label>
            <input
              id="content-title"
              type="text"
              value={title}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="Page title"
              className="mt-1.5 w-full border-0 p-0 font-display text-2xl font-semibold tracking-[-0.03em] text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-0"
            />
          </EditorialPanel>

          <EditorialPanel>
            <EditorialPanelHeading
              aside={
                <>
                  {stats.words} {stats.words === 1 ? 'word' : 'words'}
                  {stats.minutes > 0 && ` · ${stats.minutes} min read`}
                </>
              }
            >
              Content
            </EditorialPanelHeading>
            <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <kbd className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[0.7rem]">
                  /
                </kbd>
                to insert a block
              </span>
              <span className="inline-flex items-center gap-1.5">
                <kbd className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[0.7rem]">
                  {'Ctrl/⌘'} K
                </kbd>
                to add a link
              </span>
              <span className="inline-flex items-center gap-1.5">
                <kbd className="rounded border border-border bg-surface-muted px-1.5 py-0.5 font-mono text-[0.7rem]">
                  {'Ctrl/⌘'} S
                </kbd>
                to save now
              </span>
            </p>
            <BlockDocumentEditor
              documentRef={documentRef}
              initialHtml={body}
              onChange={handleDocumentChange}
              composeHref={composeHref}
            />
          </EditorialPanel>
        </div>

        <ContentEditorSettingsPanel
          title={title}
          status={status}
          onStatusChange={(next) => void handleSetStatus(next)}
          type={type}
          onTypeChange={setType}
          slug={slug}
          onSlugChange={(next) => {
            setSlugTouched(true);
            setSlug(next);
          }}
          featuredImage={featuredImage}
          onFeaturedImageChange={(url) => {
            noteEdit('type:featuredImage');
            setFeaturedImage(url);
          }}
          metaTitle={metaTitle}
          onMetaTitleChange={(value) => {
            noteEdit('type:metaTitle');
            setMetaTitle(value);
          }}
          metaDescription={metaDescription}
          onMetaDescriptionChange={(value) => {
            noteEdit('type:metaDescription');
            setMetaDescription(value);
          }}
          siteHost={siteHost}
          derivedExcerpt={derivedExcerpt}
          excerpt={excerpt}
          onExcerptChange={(value) => {
            noteEdit('type:excerpt');
            setExcerpt(value);
          }}
          generatedSummaryText={derivedExcerpt ? derivedExcerpt.replace(/…$/, '') : undefined}
          onGeneratedSummaryUse={() => noteEdit(null)}
        />
      </div>
    </div>
  );
}
