'use client';

import { AlertTriangle, Loader2, ShieldCheck } from 'lucide-react';
import type { NewsletterBroadcastAudience } from './newsletter-broadcast-types';

export interface NewsletterBroadcastAudienceCardProps {
  audience: NewsletterBroadcastAudience | null;
  loadingAudience: boolean;
  count: number;
  scheduled: boolean;
}

/**
 * Who receives the bulletin, plus the warning when the issue is scheduled for
 * a future date. The copy is part of the send confirmation and stays unchanged.
 */
export function NewsletterBroadcastAudienceCard({
  audience,
  loadingAudience,
  count,
  scheduled,
}: NewsletterBroadcastAudienceCardProps) {
  return (
    <>
      <div className="rounded-sm border border-border bg-surface-muted/40 p-4">
        <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-muted-foreground">
          <ShieldCheck size={14} aria-hidden="true" />
          Who receives this
        </div>
        {loadingAudience ? (
          <p className="mt-3 flex items-center gap-2 text-sm font-bold text-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Counting confirmed subscribers…
          </p>
        ) : (
          <p className="mt-3 text-2xl font-black tracking-[-0.03em] text-foreground">
            {count.toLocaleString()}{' '}
            <span className="text-sm font-bold tracking-normal text-muted-foreground">
              confirmed subscriber{count === 1 ? '' : 's'}
            </span>
          </p>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
          Only CRM contacts with explicit chapter email consent <em>and</em> a completed newsletter
          confirmation are included. Unconfirmed requests and anyone who unsubscribed are excluded
          automatically.
        </p>
        {audience && audience.excludedCount > 0 ? (
          <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
            {audience.excludedCount.toLocaleString()} confirmed{' '}
            {audience.excludedCount === 1 ? 'subscriber has' : 'subscribers have'} since opted out
            and will not receive it.
          </p>
        ) : null}
      </div>

      {scheduled ? (
        <div className="flex items-start gap-2.5 border border-amber-300 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-100">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            This issue is scheduled for a future date. Wait until it is published before emailing it
            to the list.
          </span>
        </div>
      ) : null}
    </>
  );
}
