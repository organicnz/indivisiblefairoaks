'use client';

import { AlertCircle } from 'lucide-react';
import type { SaveFailure } from '@/components/admin/editorial/useDocumentSession';
import type { StoredDraft } from '@/lib/draft-recovery';
import { isStaleConflict } from '@/lib/visual-edit/conflict';
import { DraftRecoveryNotice } from './DraftRecoveryNotice';

/** The one label for a failed write, shared by every save-status readout. */
export function saveFailureLabel(failure: SaveFailure | null): string | null {
  if (!failure) return null;
  return failure.via === 'manual' ? 'Save failed' : 'Autosave failed';
}

interface DocumentEditorAlertsProps {
  error: string | null;
  recovered: StoredDraft | null;
  activeSaveFailure: SaveFailure | null;
  saving: boolean;
  onDiscardRecovery: () => void;
  onAcceptRecovery: () => void;
  onRetrySave: () => void;
}

/**
 * The shared alert stack for every document editor.
 *
 * A recovered draft is a claim, never applied automatically: the author may
 * have returned to fix something on purpose, and silently replacing the page
 * they came back to is how an editor loses trust once.
 *
 * A failed write is the one state a small indicator cannot carry on its own:
 * the reason matters (a slug clash is the author's to fix, a transient database
 * error is not), and it stays on screen until the document changes. The same
 * stale-version rule protects the content editor and the bulletin because both
 * write through `useDocumentSession`.
 */
export function DocumentEditorAlerts({
  error,
  recovered,
  activeSaveFailure,
  saving,
  onDiscardRecovery,
  onAcceptRecovery,
  onRetrySave,
}: DocumentEditorAlertsProps) {
  const staleSaveConflict = isStaleConflict(activeSaveFailure?.message);
  const failureLabel = saveFailureLabel(activeSaveFailure);

  return (
    <>
      {/* A failed manual write sets both `error` and `activeSaveFailure`; the
          richer failure banner below already carries the same message. Keep a
          standalone error banner for validation and send errors, where no
          failed-write state exists. */}
      {error && !activeSaveFailure && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-accent-red bg-rose-50 px-4 py-3 text-sm font-medium text-accent-red"
        >
          <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {recovered && (
        <DraftRecoveryNotice
          recovered={recovered}
          onAccept={onAcceptRecovery}
          onDiscard={onDiscardRecovery}
        />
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
