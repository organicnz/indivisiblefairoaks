'use client';

import { ArrowLeft, Copy, Eye, History, Paintbrush, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { EditorActionBar } from '@/components/admin/editorial/EditorActionBar';
import { contentComposeHref } from '@/lib/content';
import { type ContentType, contentTypeModule } from '@/lib/content-types';

interface ContentEditorHeaderProps {
  title: string;
  contentType: ContentType;
  initialId?: number;
  slug: string;
  status: 'publish' | 'draft';
  saveState: 'idle' | 'saving' | 'saved';
  dirty: boolean;
  saveFailureLabel: string | null;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onSetStatus: (status: 'publish' | 'draft') => void;
  onDuplicate: () => void;
  showRevisions: boolean;
  onToggleRevisions: () => void;
  onPreview: () => void;
  onDelete: () => void;
  onSave: () => void;
  saving: boolean;
}

export function ContentEditorHeader({
  title,
  contentType,
  initialId,
  slug,
  status,
  saveState,
  dirty,
  saveFailureLabel,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onSetStatus,
  onDuplicate,
  showRevisions,
  onToggleRevisions,
  onPreview,
  onDelete,
  onSave,
  saving,
}: ContentEditorHeaderProps) {
  const typeModule = contentTypeModule(contentType);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link
        href="/admin/content"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary dark:text-primary-on-dark transition-colors hover:text-primary-dark focus-visible:ring-2 focus-visible:ring-primary"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        All content
      </Link>
      <EditorActionBar
        placement="header"
        dirty={dirty}
        statusSaving={saveState === 'saving'}
        saveInFlight={saving}
        failureLabel={saveFailureLabel}
        cleanLabel={initialId ? 'All changes saved' : 'Not saved yet'}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={onUndo}
        onRedo={onRedo}
        onSave={onSave}
        saveLabel="Save"
        saveDisabled={saving}
        saveIcon
        actions={
          initialId ? (
            <>
              {/*
                Disabled while a save or a link check is running. The second press
                of a double-click used to start a second check against the same
                body; the gate also guards itself, and this makes the control say
                so before the press.
              */}
              <button
                type="button"
                onClick={() => onSetStatus(status === 'publish' ? 'draft' : 'publish')}
                disabled={saving}
                className="rounded-xl border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
              >
                {status === 'publish' ? 'Move to draft' : 'Publish'}
              </button>
              <button
                type="button"
                onClick={onDuplicate}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Copy size={15} aria-hidden="true" />
                Duplicate
              </button>
              <button
                type="button"
                onClick={onToggleRevisions}
                aria-expanded={showRevisions}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-primary"
              >
                <History size={15} aria-hidden="true" />
                History
              </button>
              <button
                type="button"
                onClick={onPreview}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Eye size={15} aria-hidden="true" />
                Preview
              </button>
              {/*
                The canvas lives outside `/admin` so it can render the row at
                its real width with the site's own chrome. A new tab keeps this
                editor's unsaved state and its autosave loop intact.
              */}
              <Link
                href={contentComposeHref({ id: initialId, slug })}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-sm font-medium text-foreground transition-colors hover:border-border focus-visible:ring-2 focus-visible:ring-primary"
                title={
                  contentComposeHref({ id: initialId, slug }).startsWith('/compose/')
                    ? 'Open the full-page visual composer'
                    : 'Open the page this copy region renders into, with the region selected'
                }
              >
                <Paintbrush size={15} aria-hidden="true" />
                Compose
              </Link>
              <ConfirmAction
                label={`Delete ${title}`}
                message={`Delete “${title}”? This cannot be undone.`}
                danger
                idleClassName="rounded-xl border border-border p-2 text-accent-red transition-colors hover:bg-rose-50 focus-visible:ring-2 focus-visible:ring-primary"
                onConfirm={onDelete}
              >
                <Trash2 size={15} aria-hidden="true" />
                <span className="sr-only">Delete {typeModule.singular}</span>
              </ConfirmAction>
            </>
          ) : null
        }
      />
    </div>
  );
}
