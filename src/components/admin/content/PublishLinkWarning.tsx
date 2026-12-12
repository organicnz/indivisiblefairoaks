'use client';

import { AlertTriangle } from 'lucide-react';
import type { InternalLink } from '@/lib/content-links';
import type { LinkCheckIntent } from './usePublishLinkCheck';

interface PublishLinkWarningProps {
  links: InternalLink[];
  /** The write that was stopped, which names it back to the author. */
  intent: LinkCheckIntent | null;
  onConfirm: () => void;
  onDismiss: () => void;
}

/**
 * The links that stopped a write, and the two honest ways forward.
 *
 * The write did *not* happen when this is on screen, and the copy says so
 * first. It also lists each destination with the words the reader would click:
 * a path alone does not say which sentence on the page is wrong, and the author
 * is looking at a long document. The label answers the control they pressed —
 * **Publish** or **Save** — so the escape hatch is not a different verb.
 *
 * "Publish anyway" is not a mistake hatch for a rushed author. A link to a page
 * a colleague is still writing is a legitimate state, and the alternative — a
 * hard block — would make this feature something to work around.
 */
export function PublishLinkWarning({
  links,
  intent,
  onConfirm,
  onDismiss,
}: PublishLinkWarningProps) {
  if (links.length === 0 || intent === null) return null;

  const verb = intent === 'publish' ? 'published' : 'saved';
  const confirmLabel = intent === 'publish' ? 'Publish anyway' : 'Save anyway';

  return (
    <div
      role="alert"
      data-testid="publish-link-warning"
      className="rounded-xl border border-amber-400 bg-amber-50 px-4 py-3 text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100"
    >
      <div className="flex flex-wrap items-start gap-3">
        <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            Not {verb}:{' '}
            {links.length === 1
              ? 'one link points at a page that is not on the site.'
              : `${links.length} links point at pages that are not on the site.`}
          </p>
          <p className="mt-1 text-xs leading-relaxed">
            Fix the link, or go ahead if the page is coming later.
          </p>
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
            onClick={onDismiss}
            className="rounded-lg border border-amber-400 px-3 py-1.5 text-xs font-bold text-amber-950 transition-colors hover:bg-amber-100 focus-visible:ring-2 focus-visible:ring-amber-600 dark:border-amber-500/50 dark:text-amber-100 dark:hover:bg-amber-900/40"
          >
            Dismiss
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-amber-700 focus-visible:ring-2 focus-visible:ring-amber-600"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
