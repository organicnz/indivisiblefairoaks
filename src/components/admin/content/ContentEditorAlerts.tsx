'use client';

import { AlertCircle, RotateCcw } from 'lucide-react';
import type { SaveFailure } from '@/components/admin/editorial/useDocumentSession';
import type { StoredDraft } from '@/lib/draft-recovery';
import { isStaleConflict } from '@/lib/visual-edit/conflict';

/** The one label for a failed write, shared by the header and the banner. */
export function saveFailureLabel(failure: SaveFailure | null): string | null {
  if (!failure) return null;
  return failure.via === 'manual' ? 'Save failed' : 'Autosave failed';
}

interface ContentEditorAlertsProps {
  error: string | null;
  recovered: StoredDraft | null;
  activeSaveFailure: SaveFailure | null;
  saving: boolean;
  onDiscardRecovery: () => void;
  onAcceptRecovery: () => void;
  onRetrySave: () => void;
}

/**
 * The editor's three banners, in the order an author needs them.
 *
 * A recovered draft is a claim, never applied automatically: the author may
 * have returned to fix something on purpose, and silently replacing the page
 * they came back to is how an editor loses trust once.
 *
 * A failed autosave is the one state a small indicator cannot carry on its own:
 * the reason matters (a slug clash is the author's to fix, a transient database
 * error is not), and it stays on screen until the document changes.
 */
export function ContentEditorAlerts({
  error,
  recovered,
  activeSaveFailure,
  saving,
  onDiscardRecovery,
  onAcceptRecovery,
  onRetrySave,
}: ContentEditorAlertsProps) {
  const staleSaveConflict = isStaleConflict(activeSaveFailure?.message);
  const failureLabel = saveFailureLabel(activeSaveFailure);

  return (
    <>
      {error && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-accent-red bg-rose-50 px-4 py-3 text-sm font-medium text-accent-red"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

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
              onClick={onDiscardRecovery}
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-surface-card focus-visible:ring-2 focus-visible:ring-primary"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={onAcceptRecovery}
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
              : `${failureLabel}: ${activeSaveFailure.message}`}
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
              onClick={onRetrySave}
              disabled={saving}
              className="rounded-lg border border-accent-red px-3 py-1.5 text-xs font-bold text-accent-red transition-colors hover:bg-surface-card focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60"
            >
              Try again
            </button>
          )}
        </div>
      )}
    </>
  );
}
