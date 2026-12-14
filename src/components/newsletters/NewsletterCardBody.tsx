'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { DataPoint } from '@/components/ui/DataPoint';
import { HighlightedText } from '@/components/ui/HighlightedText';
import { NewsletterSummary } from './NewsletterSummary';
import { NewsletterTopicPills } from './NewsletterTopicPills';
import { NEWSLETTER_CARD_COPY } from './newsletter-card-copy';

type NewsletterCardBodyProps = {
  dateLabel: string;
  title: string;
  description?: string | null;
  descriptionFallback?: string;
  topics?: readonly string[] | null;
  /** The public card links the title; the editor preview renders it as text. */
  href?: string;
  query?: string;
  dataPoints?: Record<string, string>;
  /** Public-only controls that share the tag row with the label. */
  actions?: ReactNode;
};

/**
 * The one bulletin card body.
 *
 * The public archive card and the inline editor preview used to carry separate
 * date, tag, title, summary and topic markup. That is how the preview kept a
 * `line-clamp-6` summary while the archive used a text excerpt, and how the tag
 * casing drifted. Both surfaces render this component now; only the title
 * destination, search query and admin controls differ.
 */
export function NewsletterCardBody({
  dateLabel,
  title,
  description,
  descriptionFallback,
  topics,
  href,
  query,
  dataPoints,
  actions,
}: NewsletterCardBodyProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs font-bold uppercase tracking-wider text-primary-ink dark:text-accent-gold">
          <HighlightedText text={dateLabel} query={query} />
        </span>

        <div className="flex items-center gap-2">
          <span
            data-testid="newsletter-card-tag"
            className="text-[11px] font-semibold uppercase text-muted-foreground dark:text-ink-muted-on-dark"
          >
            <DataPoint name="news.bulletin_tag" as="span" initialData={dataPoints}>
              {NEWSLETTER_CARD_COPY.tag}
            </DataPoint>
          </span>
          {actions}
        </div>
      </div>

      <h3 className="font-display text-2xl font-semibold leading-snug tracking-[-0.02em]">
        {href ? (
          <Link
            href={href}
            className="transition-colors hover:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:text-primary-on-dark"
          >
            <HighlightedText text={title} query={query} />
          </Link>
        ) : (
          <HighlightedText text={title} query={query} />
        )}
      </h3>

      <NewsletterSummary
        variant="card"
        text={description}
        fallback={descriptionFallback}
        query={query}
      />
      <NewsletterTopicPills topics={topics} query={query} />
    </div>
  );
}
