import { hasNewsletterFullIssue } from '@/lib/newsletters';
import { cn } from '@/lib/utils';

type NewsletterIssueStatusProps = {
  dateLabel: string;
  body?: string | null;
  pdfUrl?: string | null;
  archiveUrl?: string | null;
  className?: string;
};

/**
 * The one issue status row: the date label and whether the record carries a
 * full issue or only its summary.
 *
 * The public detail masthead, the editor's Issue preview and the `/news`
 * latest-bulletin callout used to ask `hasNewsletterFullIssue` separately, or
 * not at all. A preview could therefore say nothing while the page said "Full
 * issue", and a future surface could pick the other wording. The rule stays in
 * `src/lib/newsletters.ts`; this module owns the presentation both surfaces
 * render, so "summary" cannot mean two things.
 */
export function NewsletterIssueStatus({
  dateLabel,
  body,
  pdfUrl,
  archiveUrl,
  className,
}: NewsletterIssueStatusProps) {
  const hasFullIssue = hasNewsletterFullIssue({ body, pdfUrl, archiveUrl });

  return (
    <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2', className)}>
      <span className="civic-section-index">{dateLabel}</span>
      <span
        data-testid="newsletter-issue-status"
        className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
      >
        {hasFullIssue ? 'Full issue' : 'Issue summary'}
      </span>
    </div>
  );
}
