'use client';

import { Archive, ArrowRight, FileText } from 'lucide-react';
import Link from 'next/link';
import { ArchiveCardShare } from '@/components/content/ArchiveCardShare';
import { DataPoint } from '@/components/ui/DataPoint';
import type { NewsletterIssuePresentation } from '@/lib/newsletter-presentation';
import {
  type NewsletterFileDestinationInput,
  newsletterFileDestinations,
} from '@/lib/newsletter-reader-files';
import { NEWSLETTER_CARD_COPY } from './newsletter-card-copy';

interface NewsletterCardFooterProps extends NewsletterFileDestinationInput {
  /** The shared issue presentation; its full-issue state chooses the CTA branch. */
  issue: NewsletterIssuePresentation;
  /** The public card links to the issue; the editor preview renders the same markup without a destination. */
  href?: string;
  /** Required with `href` on the public card; omitted in the draft preview so drafts cannot be shared. */
  title?: string;
  dataPoints?: Record<string, string>;
}

/**
 * The one bulletin card footer.
 *
 * The public archive card and the editor preview used to decide "full issue or
 * summary" and the PDF / archive labels separately, which is how the preview
 * ended up saying "Read summary" and "PDF / archive link" while readers saw
 * "Read Summary" and separate PDF / Archive links. The state comes from
 * `newsletterIssuePresentation`; `href` decides whether the call to action is a
 * link or a non-interactive preview span. Reader-facing PDF/archive trimming
 * and presence come from `newsletterFileDestinations()` in
 * `src/lib/newsletter-reader-files.ts`; this component owns the link markup,
 * labels and onsite fallback.
 */
export function NewsletterCardFooter({
  issue,
  pdfUrl,
  archiveUrl,
  href,
  title,
  dataPoints,
}: NewsletterCardFooterProps) {
  const { pdfUrl: pdf, archiveUrl: archive } = newsletterFileDestinations({
    pdfUrl,
    archiveUrl,
  });
  const share = href && title ? <ArchiveCardShare href={href} title={title} /> : null;

  const cta = (
    <>
      {issue.hasFullIssue ? (
        <DataPoint name="news.read_bulletin" as="span" initialData={dataPoints}>
          {NEWSLETTER_CARD_COPY.readFullIssue}
        </DataPoint>
      ) : (
        <span>{NEWSLETTER_CARD_COPY.readSummary}</span>
      )}
      <ArrowRight size={14} aria-hidden="true" />
    </>
  );

  const ctaClass = href
    ? 'flex min-h-6 items-center gap-1 rounded-xs text-xs font-bold text-primary-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-primary-on-dark'
    : 'flex min-h-6 items-center gap-1 rounded-xs text-xs font-bold text-primary-ink dark:text-primary-on-dark';

  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 dark:border-white/10">
      {href ? (
        <Link href={href} className={ctaClass}>
          {cta}
        </Link>
      ) : (
        <span className={ctaClass}>{cta}</span>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {pdf || archive ? (
          <div className="flex flex-wrap items-center justify-end gap-3 text-[11px] font-bold text-muted-foreground dark:text-ink-muted-on-dark">
            {pdf ? (
              <a
                href={pdf}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-6 items-center gap-1 hover:text-primary-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:text-primary-on-dark"
              >
                <FileText size={12} aria-hidden="true" />
                {NEWSLETTER_CARD_COPY.pdf}
              </a>
            ) : null}
            {archive ? (
              <a
                href={archive}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-6 items-center gap-1 hover:text-primary-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:text-primary-on-dark"
              >
                <Archive size={12} aria-hidden="true" />
                {NEWSLETTER_CARD_COPY.archive}
              </a>
            ) : null}
          </div>
        ) : (
          <span className="text-[11px] text-muted-foreground dark:text-ink-muted-on-dark">
            {NEWSLETTER_CARD_COPY.onsiteIssue}
          </span>
        )}
        {share}
      </div>
    </div>
  );
}
