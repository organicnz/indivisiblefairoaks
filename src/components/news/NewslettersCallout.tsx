import { ArrowRight, Mail } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { NewsletterIssueStatus } from '@/components/newsletters/NewsletterIssueStatus';
import { buildNewsletterCardExcerpt } from '@/lib/news-text';
import { newsletterIssuePresentation } from '@/lib/newsletter-presentation';
import type { NewsletterRow } from '@/lib/queries/civic';

type NewslettersCalloutProps = {
  /**
   * The newest published bulletin, selected by `selectLatestNewsletter`. Null
   * before the chapter has one, in which case the callout points at the archive.
   */
  latest?: NewsletterRow | null;
};

const PRIMARY_LINK =
  'group inline-flex min-h-11 items-center justify-center gap-2 border border-primary bg-primary px-4 py-3 text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card';

const SECONDARY_LINK =
  'inline-flex min-h-10 items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-primary-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:text-primary-on-dark';

function CalloutShell({ children, actions }: { children: ReactNode; actions: ReactNode }) {
  return (
    <section
      aria-labelledby="newsletters-callout-heading"
      className="civic-panel relative overflow-hidden border-l-4 border-l-accent p-6 sm:p-8"
    >
      <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-4">{children}</div>
        <div className="flex shrink-0 flex-col items-start gap-3 sm:items-end">{actions}</div>
      </div>
    </section>
  );
}

function CalloutIcon() {
  return (
    <div className="flex size-12 shrink-0 items-center justify-center border border-border bg-surface-muted text-primary-ink dark:text-primary-on-dark">
      <Mail size={21} aria-hidden="true" />
    </div>
  );
}

function PrimaryCalloutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={PRIMARY_LINK}>
      {children}
      <ArrowRight
        size={15}
        aria-hidden="true"
        className="transition-transform group-hover:translate-x-0.5 motion-reduce:transform-none"
      />
    </Link>
  );
}

/** The real bulletin branch. One presentation drives its status and CTA. */
function LatestBulletinCallout({ newsletter }: { newsletter: NewsletterRow }) {
  const issue = newsletterIssuePresentation({
    body: newsletter.body,
    pdfUrl: newsletter.pdf_url,
    archiveUrl: newsletter.archive_url,
  });
  const excerpt = buildNewsletterCardExcerpt(newsletter.description);

  return (
    <CalloutShell
      actions={
        <>
          <PrimaryCalloutLink href={`/newsletters/${newsletter.slug}`}>
            {issue.calloutCta}
          </PrimaryCalloutLink>
          <Link href="/newsletters" className={SECONDARY_LINK}>
            All bulletins
          </Link>
        </>
      }
    >
      <CalloutIcon />
      <div className="min-w-0">
        <p className="civic-section-index">Latest bulletin</p>
        <h2
          id="newsletters-callout-heading"
          className="mt-1 font-display text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
        >
          {newsletter.title}
        </h2>
        <NewsletterIssueStatus className="mt-2" dateLabel={newsletter.date_label} issue={issue} />
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground dark:text-ink-on-dark">
          {excerpt || 'Open the issue for the complete bulletin.'}
        </p>
      </div>
    </CalloutShell>
  );
}

/** The no-bulletins-yet branch: static archive copy and one destination. */
function ArchiveNewslettersCallout() {
  return (
    <CalloutShell
      actions={
        <PrimaryCalloutLink href="/newsletters">
          Read newsletters &amp; bulletins
        </PrimaryCalloutLink>
      }
    >
      <CalloutIcon />
      <div className="min-w-0">
        <p className="civic-section-index">Newsletters</p>
        <h2
          id="newsletters-callout-heading"
          className="mt-1 font-display text-2xl font-semibold tracking-[-0.03em] sm:text-3xl"
        >
          Bulletins &amp; news blasts
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground dark:text-ink-on-dark">
          Monthly bulletins and the legacy newsletter PDFs have a dedicated archive, separate from
          articles and meeting materials.
        </p>
      </div>
    </CalloutShell>
  );
}

/**
 * The one route from `/news` into the bulletin surface.
 *
 * The featured branch and the archive fallback are separate components, so the
 * real-bulletin markup does not carry the empty-state copy or the other way
 * round. Both use the same shell and the same 12px mail plate.
 */
export function NewslettersCallout({ latest = null }: NewslettersCalloutProps) {
  return latest ? <LatestBulletinCallout newsletter={latest} /> : <ArchiveNewslettersCallout />;
}
