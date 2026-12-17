'use client';

import { CheckCircle2 } from 'lucide-react';
import type { NewsletterBroadcastResult } from '@/lib/actions/civic-newsletter-broadcast';

export interface NewsletterBroadcastSentPanelProps {
  result: NewsletterBroadcastResult;
  count: number;
}

/** The completion panel shown after the campaign is queued for the audience. */
export function NewsletterBroadcastSentPanel({ result, count }: NewsletterBroadcastSentPanelProps) {
  return (
    <div className="space-y-4 text-center">
      <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
        <CheckCircle2 size={24} aria-hidden="true" />
      </div>
      <div>
        <p className="text-sm font-bold text-foreground">
          Queued for {result.recipientCount ?? count} confirmed subscribers
        </p>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          The campaign is in the CRM broadcast log with delivery progress and a per-recipient
          record. A second send of this bulletin is blocked by its source slug.
        </p>
      </div>
      {result.warning ? (
        <p className="rounded-sm border border-amber-300 bg-amber-50 p-3 text-left text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100">
          {result.warning}
        </p>
      ) : null}
      <a
        href="/admin/crm/broadcasts"
        className="inline-flex min-h-10 items-center justify-center rounded-sm border border-border px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        Open campaign log
      </a>
    </div>
  );
}
