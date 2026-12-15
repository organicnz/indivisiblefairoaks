'use client';

import { RotateCcw } from 'lucide-react';
import type { StoredDraft } from '@/lib/draft-recovery';

export interface DraftRecoveryNoticeProps {
  recovered: StoredDraft;
  onAccept: () => void;
  onDiscard: () => void;
  /** `dark` fits the composer inspector; `light` fits the admin documents. */
  tone?: 'light' | 'dark';
  className?: string;
}

/**
 * The one "we found unsaved work" notice for every editor surface.
 *
 * The copy, the timestamp format and the two choices are identical everywhere
 * because the decision is identical. Accepting is always an explicit action;
 * nothing here applies a stored draft on its own.
 */
export function DraftRecoveryNotice({
  recovered,
  onAccept,
  onDiscard,
  tone = 'light',
  className,
}: DraftRecoveryNoticeProps) {
  const dark = tone === 'dark';
  const foundAt = new Date(recovered.savedAt).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

  return (
    <div
      role="status"
      data-testid="draft-recovery-notice"
      className={
        className ??
        (dark
          ? 'flex flex-wrap items-center gap-2 rounded-lg border border-sky-400/40 bg-sky-500/10 px-3 py-2 text-[11px] text-sky-100'
          : 'flex flex-wrap items-center gap-3 rounded-xl border border-primary bg-blue-50 px-4 py-3')
      }
    >
      <RotateCcw
        size={dark ? 13 : 16}
        className={
          dark ? 'shrink-0 text-sky-300' : 'shrink-0 text-primary dark:text-primary-on-dark'
        }
        aria-hidden="true"
      />
      <p
        className={
          dark
            ? 'min-w-0 flex-1 font-medium text-sky-50'
            : 'min-w-0 flex-1 text-sm font-medium text-foreground'
        }
      >
        Unsaved changes from {foundAt} were found in this browser.
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onDiscard}
          className={
            dark
              ? 'rounded-md border border-white/15 bg-white/5 px-2 py-1 text-[11px] font-bold text-slate-200 transition-colors hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400'
              : 'rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-surface-card focus-visible:ring-2 focus-visible:ring-primary'
          }
        >
          Discard
        </button>
        <button
          type="button"
          onClick={onAccept}
          className={
            dark
              ? 'rounded-md bg-sky-500 px-2 py-1 text-[11px] font-black text-white transition-colors hover:bg-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300'
              : 'rounded-lg bg-primary px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-primary-dark focus-visible:ring-2 focus-visible:ring-primary'
          }
        >
          Restore them
        </button>
      </div>
    </div>
  );
}
