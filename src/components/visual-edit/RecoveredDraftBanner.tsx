'use client';

import { History } from 'lucide-react';

export interface RecoveredDraftBannerProps {
  visible: boolean;
  blockedReason: string | null;
  onRestore: () => void;
  onDiscard: () => void;
}

/**
 * A local copy from a previous session, offered rather than applied.
 *
 * It disappears the moment the operator does anything else, because after that
 * the decision has been made for them and the banner would be a lie.
 */
export function RecoveredDraftBanner({
  visible,
  blockedReason,
  onRestore,
  onDiscard,
}: RecoveredDraftBannerProps) {
  if (!visible) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-3 top-20 z-50 mx-auto flex max-w-2xl items-center gap-3 rounded-2xl border border-accent-gold/40 bg-secondary/95 px-4 py-3 text-ink-on-dark shadow-float backdrop-blur-md"
    >
      <History size={16} className="shrink-0 text-accent-gold" aria-hidden="true" />
      <p className="flex-1 text-xs font-semibold">
        An unsaved copy of this page from your last session was found.
      </p>
      <button
        type="button"
        onClick={onRestore}
        disabled={Boolean(blockedReason)}
        title={blockedReason ?? 'Restore the unsaved copy onto the loaded document'}
        className="rounded-lg bg-accent px-2.5 py-1 text-xs font-bold text-ink-strong hover:bg-accent-gold disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-accent"
      >
        Restore
      </button>
      <button
        type="button"
        onClick={onDiscard}
        className="rounded-lg border border-white/15 px-2.5 py-1 text-xs font-bold text-ink-on-dark hover:bg-white/10"
      >
        Discard
      </button>
    </div>
  );
}
