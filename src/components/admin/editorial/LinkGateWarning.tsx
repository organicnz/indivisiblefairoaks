'use client';

import { AlertTriangle } from 'lucide-react';
import type { InternalLink } from '@/lib/content-links';
import type { LinkGateIntent } from './useLinkGate';

interface LinkGateWarningProps {
  links: InternalLink[];
  /** The write that was stopped, which names it back to the author. */
  intent: LinkGateIntent | null;
  onConfirm: () => void;
  /** Where the banner sits; a dialog and the overlay place it differently. */
  className?: string;
}

/**
 * The verb, the escape hatch and the sentence for each checked write.
 *
 * A send is named separately because the email cannot be recalled. A publish
 * and a save share the wording because both are writes the author can still
 * change afterwards.
 */
const COPY: Record<LinkGateIntent, { verb: string; confirm: string; hint: string }> = {
  publish: {
    verb: 'published',
    confirm: 'Publish anyway',
    hint: 'Fix the link, or go ahead if the page is coming later.',
  },
  save: {
    verb: 'saved',
    confirm: 'Save anyway',
    hint: 'Fix the link, or go ahead if the page is coming later.',
  },
  send: {
    verb: 'sent',
    confirm: 'Send anyway',
    hint: 'Fix the link first, or send if the page is coming later.',
  },
};

/**
 * The links that stopped a write, and the two honest ways forward.
 *
 * The write did *not* happen when this is on screen, and the copy says so
 * first. It also lists each destination with the words the reader would click:
 * a path alone does not say which sentence on the page is wrong, and the author
 * is looking at a long document. The label answers the control they pressed —
 * **Publish**, **Save** or **Send** — so the escape hatch is not a different
 * verb. A send is named separately because the email cannot be recalled.
 *
 * "Publish anyway" is not a mistake hatch for a rushed author. A link to a page
 * a colleague is still writing is a legitimate state, and the alternative — a
 * hard block — would make this feature something to work around.
 *
 * There is deliberately no Dismiss. The banner holds autosave, so hiding it
 * would resume the idle timer and write the body it just refused, seconds later
 * and with nothing on screen. That is the same argument as the stale-version
 * banner's missing dismiss: a control that only re-arms the write it stopped.
 * The author's ways forward are the link, or the override.
 *
 * One component for the content editor, the bulletin editor, the bulletin send
 * dialog and the in-page visual editor: copies of this copy would drift on the
 * one thing it exists to say.
 */
export function LinkGateWarning({
  links,
  intent,
  onConfirm,
  className = '',
}: LinkGateWarningProps) {
  if (links.length === 0 || intent === null) return null;

  const copy = COPY[intent];

  return (
    <div
      role="alert"
      data-testid="publish-link-warning"
      className={`rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100 ${className}`.trim()}
    >
      <div className="flex flex-wrap items-start gap-3">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            Not {copy.verb}:{' '}
            {links.length === 1
              ? 'one link points at a page that is not on the site.'
              : `${links.length} links point at pages that are not on the site.`}
          </p>
          <p className="mt-1 text-xs leading-relaxed">{copy.hint}</p>
          <ul className="mt-2 space-y-1 text-xs">
            {links.map((link) => (
              <li key={link.path} className="truncate">
                <span className="font-bold">{link.path}</span>
                {link.text !== link.path && (
                  <span className="text-amber-800 dark:text-amber-200"> — {link.text}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-amber-700 focus-visible:ring-2 focus-visible:ring-amber-600"
          >
            {copy.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
