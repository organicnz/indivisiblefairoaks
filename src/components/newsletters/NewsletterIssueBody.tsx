import { EditorialBody } from '@/components/editorial/EditorialBody';
import { SECTION_TITLE } from '@/components/layout/PageMasthead';
import { hasNewsletterFullIssue } from '@/lib/newsletters';
import { cn } from '@/lib/utils';

type NewsletterIssueBodyProps = {
  description?: string | null;
  body?: string | null;
  pdfUrl?: string | null;
  archiveUrl?: string | null;
  /**
   * The public page uses the full article panel; the editor's narrow preview
   * column uses the compact variant. The state rule and the copy stay here.
   */
  variant?: 'page' | 'preview';
  className?: string;
};

/**
 * The bulletin issue reader.
 *
 * This is the article panel on `/newsletters/[slug]`, and the editor preview
 * renders the same component so an author can read the issue body before
 * publishing. The full issue label, the summary fallback and the "archived as a
 * summary" note used to live only in the route; the preview would have been a
 * second, less honest reader.
 */
export function NewsletterIssueBody({
  description,
  body,
  pdfUrl,
  archiveUrl,
  variant = 'page',
  className,
}: NewsletterIssueBodyProps) {
  const issueBody = body?.trim() ?? '';
  const summary = description?.trim() ?? '';
  // The panel label follows readable body copy, not the presence of a file: an
  // empty block body with a PDF attached is still an issue summary in this
  // panel, and the file links sit below it on the public page.
  const hasIssueBody = hasNewsletterFullIssue({ body: issueBody });
  const hasFile = Boolean(pdfUrl?.trim() || archiveUrl?.trim());
  const hasFullIssue = hasIssueBody || hasFile;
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
        <p className="civic-section-index">{hasIssueBody ? 'The full issue' : 'Issue summary'}</p>
        <h2 className={cn('mt-2', SECTION_TITLE)}>
          {hasIssueBody ? 'From the chapter' : 'What this issue covers'}
        </h2>

        {hasIssueBody ? (
          <EditorialBody body={issueBody} />
        ) : summary ? (
          <p className="mt-5 break-words text-base leading-8 text-muted-foreground">{summary}</p>
        ) : null}

        {!hasFullIssue ? (
          <p className="mt-6 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
            This bulletin is archived as a summary. No full issue text or file is attached to this
            record yet.
          </p>
        ) : null}
      </div>
    </div>
  );
}
