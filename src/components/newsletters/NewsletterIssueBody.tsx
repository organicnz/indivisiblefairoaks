import { EditorialBody } from '@/components/editorial/EditorialBody';
import { SECTION_TITLE } from '@/components/layout/PageMasthead';
import type { NewsletterIssuePresentation } from '@/lib/newsletter-presentation';
import { cn } from '@/lib/utils';

type NewsletterIssueBodyProps = {
  issue: NewsletterIssuePresentation;
  description?: string | null;
  body?: string | null;
  /**
   * The public page uses the full article panel; the editor's narrow preview
   * column uses the compact variant. The label and heading come from the shared
   * presentation, so the two variants cannot disagree.
   */
  variant?: 'page' | 'preview';
  className?: string;
};

/**
 * The bulletin issue reader.
 *
 * This is the article panel on `/newsletters/[slug]`, and the editor preview
 * renders the same component so an author can read the issue body before
 * publishing. The full-issue label, the summary fallback and the "archived as a
 * summary" note are driven by `newsletterIssuePresentation`; this component
 * does not decide them again.
 */
export function NewsletterIssueBody({
  issue,
  description,
  body,
  variant = 'page',
  className,
}: NewsletterIssueBodyProps) {
  const issueBody = body?.trim() ?? '';
  const summary = description?.trim() ?? '';
  const preview = variant === 'preview';

  return (
    // The panel owns the public reader scope instead of trusting its host.
    // `/newsletters/[slug]` already sits inside `.civic-page`; the editor
    // preview does not. Putting the scope here means both get the same cream
    // plate, 2px radius and 11px/700 label without a per-context override.
    <div className="civic-page">
      <div
        data-testid="newsletter-issue-body"
        className={cn(
          'newsletter-issue-body civic-panel',
          preview ? 'p-4 sm:p-5' : 'p-6 sm:p-8',
          className
        )}
      >
        <p className="civic-section-index">{issue.bodyLabel}</p>
        <h2 className={cn('mt-2', SECTION_TITLE)}>{issue.bodyHeading}</h2>

        {issue.hasReadableBody ? (
          <EditorialBody body={issueBody} />
        ) : summary ? (
          <p className="mt-5 break-words text-base leading-8 text-muted-foreground">{summary}</p>
        ) : null}

        {!issue.hasFullIssue ? (
          <p className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
            This bulletin is archived as a summary. No full issue text or file is attached to this
            record yet.
          </p>
        ) : null}
      </div>
    </div>
  );
}
