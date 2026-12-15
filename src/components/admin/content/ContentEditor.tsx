'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { EditorComposition } from '@/components/admin/editorial/EditorComposition';
import { editorActionBarState } from '@/components/admin/editorial/editor-action-state';
import { LinkGateWarning } from '@/components/admin/editorial/LinkGateWarning';
import { useDocumentSession } from '@/components/admin/editorial/useDocumentSession';
import {
  EDITOR_DRAFT_WRITE_DELAY_MS,
  useDraftRecovery,
} from '@/components/admin/editorial/useDraftRecovery';
import { useEditorHistory } from '@/components/admin/editorial/useEditorHistory';
import type { EditorDocumentChange } from '@/components/editor';
import { surfaceForContentType } from '@/lib/blocks';
import { contentComposeHref } from '@/lib/content';
import { contentTypeModule } from '@/lib/content-types';
import { editorialReadingStatsFromHtml } from '@/lib/editorial-metrics';
import { htmlToExcerpt } from '@/lib/sanitize';
import { ContentEditorActions } from './ContentEditorActions';
import { ContentEditorDocumentPanel } from './ContentEditorDocumentPanel';
import { ContentEditorSettingsPanel } from './ContentEditorSettingsPanel';
import type { ContentEditorInitial } from './content-editor-model';
import { RevisionsPanel } from './RevisionsPanel';
import { useContentEditorActions } from './useContentEditorActions';
import { useContentEditorFields } from './useContentEditorFields';
import { useContentEditorSave } from './useContentEditorSave';
import { useContentEditorShortcuts } from './useContentEditorShortcuts';
import { usePublishLinkCheck } from './usePublishLinkCheck';

interface Props {
  initial: ContentEditorInitial;
  /** Rendered on the server so the search preview has no hydration mismatch. */
  siteHost: string;
}

/**
 * The page/post/news editor shell.
 *
 * This component only composes focused units:
 *
 * - `useContentEditorFields` owns the editable document and its block handle.
 * - `useDocumentSession` owns document identity, dirty state, save failures and
 *   the close warning. Both this editor and the bulletin modal use it.
 * - `useContentEditorSave` owns persistence, autosave and the guarded status
 *   change; `useContentEditorActions` owns duplicate, delete and revisions.
 * - `EditorComposition` owns the shared workspace, action bar, alert stack,
 *   history scope and preview controller.
 * - `ContentEditorActions` owns the content-row secondary actions; the document
 *   panel and settings panel stay independent components.
 *
 * Nothing here redefines what "same document" means. Every comparison is the
 * shared session's serialization of the one `EditorFields` object below.
 */
export function ContentEditor({ initial, siteHost }: Props) {
  const router = useRouter();
  const [showRevisions, setShowRevisions] = useState(false);
  /** A link banner is holding a write, so autosave must not go behind it. */
  const [linkGatePending, setLinkGatePending] = useState(false);

  const {
    fields,
    documentRef,
    documentRevision,
    applyFields,
    applySnapshot,
    handleDocumentChange,
    handleTitleChange,
    handleSlugChange,
    handleTypeChange,
    handleFeaturedImageChange,
    handleMetaTitleChange,
    handleMetaDescriptionChange,
    handleExcerptChange,
    setStatus,
  } = useContentEditorFields(initial);

  const session = useDocumentSession({ document: fields });
  const { dirty, saving, error, saveState, activeSaveFailure, initialSnapshot, snapshot } = session;

  const history = useEditorHistory({ snapshot, restoreSnapshot: applySnapshot });
  const { noteEdit, canUndo, canRedo, undo, redo, applyWithHistory } = history;

  const save = useContentEditorSave({
    initial,
    fields,
    documentRef,
    documentRevision,
    session,
    setStatus,
    router,
    autosaveBlocked: linkGatePending,
  });

  /**
   * Every write that can reach a live page goes through this: the publish
   * controls, Cmd/Ctrl+S, the Save button, and a manual save of a document that
   * is already published. A draft is not checked — its links may point at pages
   * that are still being written, and nothing is live until the publish happens.
   * Autosave is not checked, and is *held* while a banner is up: a stopped save
   * leaves the document dirty, so the idle timer would otherwise write the same
   * body seconds later behind a banner that says "Not saved".
   */
  const linkCheck = usePublishLinkCheck({
    body: fields.body,
    slug: fields.slug,
    enabled: Boolean(initial.id),
    live: fields.status === 'publish',
    publish: (next, options) => void save.handleSetStatus(next, options),
    save: (options) => void save.handleSave(undefined, options),
    onPendingChange: setLinkGatePending,
  });

  useContentEditorShortcuts({
    onSave: () => void linkCheck.requestSave(),
    onUndo: undo,
    onRedo: redo,
  });

  const actions = useContentEditorActions({
    contentId: initial.id,
    session,
    applyFields,
    expectedUpdatedAt: save.expectedUpdatedAt,
    router,
  });

  const {
    recovered,
    accept: acceptRecovery,
    discard: discardRecovery,
  } = useDraftRecovery({
    contentId: initial.id,
    serverSnapshot: initialSnapshot,
    snapshot,
    dirty,
    applySnapshot: applyWithHistory,
    writeDelayMs: EDITOR_DRAFT_WRITE_DELAY_MS,
  });

  const stats = useMemo(() => editorialReadingStatsFromHtml(fields.body), [fields.body]);
  const derivedExcerpt = useMemo(() => htmlToExcerpt(fields.body, 155), [fields.body]);
  const composeHref = initial.id ? contentComposeHref({ id: initial.id, slug: fields.slug }) : null;

  const onTitleChange = useCallback(
    (value: string) => {
      noteEdit('type:title');
      handleTitleChange(value);
    },
    [handleTitleChange, noteEdit]
  );

  const onDocumentChange = useCallback(
    (change: EditorDocumentChange) => {
      noteEdit(change.intent);
      handleDocumentChange(change);
    },
    [handleDocumentChange, noteEdit]
  );

  const busy = saving || linkCheck.checking;
  const actionBarState = editorActionBarState({
    dirty,
    failure: activeSaveFailure,
    activity: saving
      ? { kind: 'saving', busyLabel: 'Save' }
      : linkCheck.checking
        ? { kind: 'saving', statusLabel: 'Checking links…', busyLabel: 'Save' }
        : saveState === 'saving'
          ? { kind: 'idle', autoSaving: true, canSave: true }
          : { kind: 'idle', canSave: true },
  });

  return (
    <div className="mx-auto max-w-5xl">
      <EditorComposition
        placement="header"
        history={{ canUndo, canRedo, onUndo: undo, onRedo: redo }}
        alerts={{
          error,
          recovered,
          activeSaveFailure,
          saving,
          onDiscardRecovery: discardRecovery,
          onAcceptRecovery: acceptRecovery,
          onRetrySave: () => void linkCheck.requestSave(),
        }}
        documentField={{
          label: 'Content',
          aside: (
            <>
              {stats.words} {stats.words === 1 ? 'word' : 'words'}
              {stats.minutes > 0 && ` · ${stats.minutes} min read`}
            </>
          ),
          hints: (
            <>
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
            </>
          ),
          // The same `fields.body` that autosave persists seeds the document.
          // There is no second copy of the initial body: the raw stored string
          // is shown once and saved unchanged until the author edits content.
          initialHtml: fields.body,
          documentRef,
          onChange: onDocumentChange,
          composeHref,
          surface: surfaceForContentType(fields.type).id,
        }}
        preview={
          initial.id
            ? {
                mode: 'dialog',
                input: {
                  previewKey: contentTypeModule(fields.type).type,
                  title: fields.title,
                  body: fields.body,
                  featuredImage: fields.featuredImage,
                  createdAt: initial.createdAt ?? null,
                },
              }
            : null
        }
        actionBar={{
          state: actionBarState,
          cleanLabel: initial.id ? 'All changes saved' : 'Not saved yet',
          actions: (
            <ContentEditorActions
              title={fields.title}
              contentType={fields.type}
              initialId={initial.id}
              slug={fields.slug}
              status={fields.status}
              busy={busy}
              showRevisions={showRevisions}
              onSetStatus={(next) => void linkCheck.requestStatus(next)}
              onDuplicate={() => void actions.duplicatePage()}
              onToggleRevisions={() => setShowRevisions((visible) => !visible)}
              onDelete={() => void actions.deletePage()}
            />
          ),
          save: {
            label: 'Save',
            onSave: linkCheck.requestSave,
            icon: true,
          },
        }}
        headerLeading={
          <Link
            href="/admin/content"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary dark:text-primary-on-dark transition-colors hover:text-primary-dark focus-visible:ring-2 focus-visible:ring-primary"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            All content
          </Link>
        }
        beforeWorkspace={
          <>
            <LinkGateWarning
              links={linkCheck.broken}
              intent={linkCheck.intent}
              onConfirm={linkCheck.confirm}
            />
            {showRevisions && initial.id && (
              <RevisionsPanel
                revisions={actions.revisions}
                current={fields}
                onLoad={actions.loadRevisions}
                onRestore={actions.restoreRevision}
              />
            )}
          </>
        }
        workspaceClassName="gap-6 lg:grid-cols-[1fr_18rem]"
        mainClassName="space-y-4"
        rail={
          <ContentEditorSettingsPanel
            title={fields.title}
            status={fields.status}
            onStatusChange={(next) => void linkCheck.requestStatus(next)}
            type={fields.type}
            onTypeChange={handleTypeChange}
            slug={fields.slug}
            onSlugChange={handleSlugChange}
            featuredImage={fields.featuredImage}
            onFeaturedImageChange={(url) => {
              noteEdit('type:featuredImage');
              handleFeaturedImageChange(url);
            }}
            metaTitle={fields.metaTitle}
            onMetaTitleChange={(value) => {
              noteEdit('type:metaTitle');
              handleMetaTitleChange(value);
            }}
            metaDescription={fields.metaDescription}
            onMetaDescriptionChange={(value) => {
              noteEdit('type:metaDescription');
              handleMetaDescriptionChange(value);
            }}
            siteHost={siteHost}
            derivedExcerpt={derivedExcerpt}
            excerpt={fields.excerpt}
            onExcerptChange={(value) => {
              noteEdit('type:excerpt');
              handleExcerptChange(value);
            }}
            generatedSummaryText={derivedExcerpt ? derivedExcerpt.replace(/…$/, '') : undefined}
            onGeneratedSummaryUse={() => noteEdit(null)}
          />
        }
      >
        {(documentField) => (
          <ContentEditorDocumentPanel
            title={fields.title}
            contentType={fields.type}
            documentField={documentField}
            onTitleChange={onTitleChange}
          />
        )}
      </EditorComposition>
    </div>
  );
}
