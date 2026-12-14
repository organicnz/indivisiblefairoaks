import type { NewsletterIssuePresentation } from '@/lib/newsletter-presentation';
import { cn } from '@/lib/utils';

type NewsletterIssueStatusProps = {
  dateLabel: string;
  issue: NewsletterIssuePresentation;
  className?: string;
};

/**
 * The one issue status row: the date label and whether the record carries a
 * full issue or only its summary.
 *
 * The public detail masthead, the editor's Issue preview and the `/news`
 * latest-bulletin callout all render this row. The label itself comes from
 * `newsletterIssuePresentation`, so this component cannot disagree with the
 * body panel or the callout about the same record.
 */
export function NewsletterIssueStatus({ dateLabel, issue, className }: NewsletterIssueStatusProps) {
  return (
    <div className={cn('flex flex-wrap items-center gap-x-4 gap-y-2', className)}>
      <span className="civic-section-index">{dateLabel}</span>
      <span
        data-testid="newsletter-issue-status"
        className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
      >
        {issue.statusLabel}
      </span>
    </div>
  );
}
