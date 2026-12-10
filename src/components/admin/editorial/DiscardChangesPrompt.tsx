'use client';

import type { RefObject } from 'react';

export interface DiscardChangesPromptProps {
  /** One sentence naming what is about to be lost. */
  description: string;
  onCancel: () => void;
  onDiscard: () => void;
  /** Focus moves here when the prompt appears, so the safe answer is first. */
  cancelRef?: RefObject<HTMLButtonElement | null>;
}

const HEADING_ID = 'discard-changes-heading';
const DESCRIPTION_ID = 'discard-changes-description';

/**
 * The inline "throw this away?" banner a document modal shows before closing.
 *
 * It is inline rather than a dialog inside the dialog: a second modal loses the
 * author's place, and the question is small enough for one line. Both answers
 * are buttons, the safe one takes focus, and the heading and description are
 * wired through `aria-labelledby`/`aria-describedby` so the region is announced
 * as a question rather than as a strip of buttons.
 */
export function DiscardChangesPrompt({
  description,
  onCancel,
  onDiscard,
  cancelRef,
}: DiscardChangesPromptProps) {
  return (
    <div
      role="alertdialog"
      aria-labelledby={HEADING_ID}
      aria-describedby={DESCRIPTION_ID}
      className="flex shrink-0 flex-col gap-3 border-b border-amber-300 bg-amber-50 px-5 py-3 text-amber-950 sm:flex-row sm:items-center sm:justify-between sm:px-6 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <div>
        <p id={HEADING_ID} className="text-sm font-bold">
          Discard unsaved changes?
        </p>
        <p id={DESCRIPTION_ID} className="text-xs">
          {description}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <button
          ref={cancelRef}
          type="button"
          onClick={onCancel}
          className="min-h-9 rounded-sm border border-amber-400 bg-surface-card px-3 py-1.5 text-xs font-bold text-amber-950 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 dark:border-amber-500/50 dark:bg-transparent dark:text-amber-100 dark:hover:bg-amber-900/40"
        >
          Keep editing
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="min-h-9 rounded-sm bg-amber-900 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-amber-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600"
        >
          Discard
        </button>
      </div>
    </div>
  );
}
