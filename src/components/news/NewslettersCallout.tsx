import { ArrowRight, Mail } from 'lucide-react';
import Link from 'next/link';
import { NewsletterIssueStatus } from '@/components/newsletters/NewsletterIssueStatus';
import { buildNewsletterCardExcerpt } from '@/lib/news-text';
import { hasNewsletterFullIssue } from '@/lib/newsletters';
import type { NewsletterRow } from '@/lib/queries/civic';

type NewslettersCalloutProps = {
  /**
   * The newest published bulletin, selected by `selectLatestNewsletter`. Null
   * before the chapter has one, in which case the callout points at the archive
   * and keeps its general description.
   */
  latest?: NewsletterRow | null;
};

/**
 * The one route from `/news` into the bulletin surface.
 *
 * The callout used to be static copy: it said a dedicated archive existed even
 * after bulletins were published, while `/news` itself could have no posts yet.
 * With a real row it features that issue — title, date, summary and the same
 * full-issue/summary status the detail page prints — so the news page always
 * offers the chapter's newest publication, not a generic banner. The archive
 * link stays, because the callout is still the route to every bulletin.
 */
export function NewslettersCallout({ latest = null }: NewslettersCalloutProps) {
  const excerpt = latest ? buildNewsletterCardExcerpt(latest.description) : '';
  const hasFullIssue = latest
    ? hasNewsletterFullIssue({
        body: latest.body,
        pdfUrl: latest.pdf_url,
        archiveUrl: latest.archive_url,
      })
    : false;
  const actionHref = latest ? `/newsletters/${latest.slug}` : '/newsletters';
  const actionLabel = latest
    ? hasFullIssue
      ? 'Read the latest bulletin'
      : 'Read the latest summary'
    : 'Read newsletters & bulletins';

  return (
    <section
      aria-labelledby="newsletters-callout-heading"
      className="civic-panel relative overflow-hidden border-l-4 border-l-accent p-6 sm:p-8"
    >
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <div className="flex size-12 shrink-0 items-center justify-center border border-border bg-surface-muted text-primary-ink dark:text-primary-on-dark">
            <Mail size={21} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="civic-section-index">{latest ? 'Latest bulletin' : 'Newsletters'}</p>
            <h2
              id="newsletters-callout-heading"
              className="mt-1 font-display text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
            >
              {latest?.title ?? <>Bulletins &amp; news blasts</>}
            </h2>
            {latest ? (
              <NewsletterIssueStatus
                className="mt-2"
                dateLabel={latest.date_label}
                body={latest.body}
                pdfUrl={latest.pdf_url}
                archiveUrl={latest.archive_url}
              />
            ) : null}
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground dark:text-ink-on-dark">
              {latest ? (
                excerpt || 'Open the issue for the complete bulletin.'
              ) : (
                <>
                  Monthly bulletins and the legacy newsletter PDFs have a dedicated archive,
                  separate from articles and meeting materials.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-start gap-3 sm:items-end">
          <Link
            href={actionHref}
            className="group inline-flex min-h-11 items-center justify-center gap-2 border border-primary bg-primary px-4 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card"
          >
            {actionLabel}
            <ArrowRight
              size={15}
              aria-hidden="true"
              className="transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
            />
          </Link>
          {latest ? (
            <Link
              href="/newsletters"
              className="inline-flex min-h-10 items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-primary-on-dark"
            >
              All bulletins
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
