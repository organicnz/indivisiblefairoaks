'use client';

import { Copy, History, Paintbrush, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { contentComposeHref } from '@/lib/content';
import { type ContentType, contentTypeModule } from '@/lib/content-types';

interface ContentEditorActionsProps {
  title: string;
  contentType: ContentType;
  initialId?: number;
  slug: string;
  status: 'publish' | 'draft';
  busy: boolean;
  showRevisions: boolean;
  onSetStatus: (status: 'publish' | 'draft') => void;
  onDuplicate: () => void;
  onToggleRevisions: () => void;
  onDelete: () => void;
}

/**
 * The content surface's secondary actions, slotted into the shared action bar.
 *
 * Preview is not here: the shared editor composition owns the preview trigger
 * and its dialog state. This component keeps only actions that are genuinely
 * specific to a content row.
 */
export function ContentEditorActions({
  title,
  contentType,
  initialId,
  slug,
  status,
  busy,
  showRevisions,
  onSetStatus,
  onDuplicate,
  onToggleRevisions,
  onDelete,
}: ContentEditorActionsProps) {
  if (!initialId) return null;
  const typeModule = contentTypeModule(contentType);
  return (
    <>
      {/*
        Disabled while a save or a link check is running. The second press of a
        double-click used to start a second check against the same body; the
        gate also guards itself, and this makes the control say so before the
        press.
      */}
      <button
        type="button"
        onClick={() => onSetStatus(status === 'publish' ? 'draft' : 'publish')}
        disabled={busy}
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
      {/*
        The canvas lives outside `/admin` so it can render the row at its real
        width with the site's own chrome. A new tab keeps this editor's unsaved
        state and its autosave loop intact.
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
  );
}
