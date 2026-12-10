'use client';

import { AlertCircle, Check, Loader2 } from 'lucide-react';

export interface DocumentSaveStatusProps {
  /** The visible document differs from the last saved one. */
  dirty: boolean;
  /** A write is in flight. */
  saving: boolean;
  /**
   * A failed write's sentence.
   *
   * It wins over every other state, because "unsaved changes" describes the
   * document while this describes the write the author just attempted.
   */
  failureLabel?: string | null;
  /** What to say when the document is clean and stored. */
  cleanLabel: string;
  /** What a write in flight says. */
  savingLabel?: string;
  className?: string;
}

/**
 * The one save-status readout for every document surface.
 *
 * The content editor's header and the bulletin modal's footer each spelled out
 * the same four states — failure, saving, unsaved, saved — with the same
 * icons and a different colour per surface. The wording that differs between
 * them is a prop; the state machine is not. A surface that adds a state here
 * adds it everywhere, which is what keeps "saved" from meaning two things.
 *
 * The region is `role="status"` and `aria-live="polite"`, so the state is
 * announced rather than only coloured.
 */
export function DocumentSaveStatus({
  dirty,
  saving,
  failureLabel,
  cleanLabel,
  savingLabel = 'Saving…',
  className = '',
}: DocumentSaveStatusProps) {
  const tone = failureLabel
    ? 'font-semibold text-accent-red'
    : dirty || saving
      ? 'font-semibold text-accent-gold'
      : 'text-muted-foreground';

  return (
    <span
      role="status"
      aria-live="polite"
      className={`inline-flex items-center gap-1.5 ${tone} ${className}`.trim()}
    >
      {failureLabel ? (
        <>
          <AlertCircle size={13} aria-hidden="true" />
          {failureLabel}
        </>
      ) : saving ? (
        <>
          <Loader2 size={13} className="animate-spin" aria-hidden="true" />
          {savingLabel}
        </>
      ) : dirty ? (
        <>
          <AlertCircle size={13} aria-hidden="true" />
          Unsaved changes
        </>
      ) : (
        <>
          <Check size={13} aria-hidden="true" />
          {cleanLabel}
        </>
      )}
    </span>
  );
}
