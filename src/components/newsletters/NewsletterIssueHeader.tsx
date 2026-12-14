import { type LucideIcon, Newspaper } from 'lucide-react';
import type { ReactNode } from 'react';
import { MASTHEAD_INTRO, MASTHEAD_TITLE, PageMasthead } from '@/components/layout/PageMasthead';
import { NewsletterIssueStatus } from '@/components/newsletters/NewsletterIssueStatus';
import { NewsletterTopicPills } from '@/components/newsletters/NewsletterTopicPills';
import { buildNewsletterCardExcerpt } from '@/lib/news-text';
import type { NewsletterIssuePresentation } from '@/lib/newsletters';
import { cn } from '@/lib/utils';

type NewsletterIssueHeaderProps = {
  title: string;
  dateLabel: string;
  description?: string | null;
  topics?: readonly string[] | null;
  /** The one issue presentation, computed by the surface from the record. */
  issue: NewsletterIssuePresentation;
  /**
   * `page` renders the public PageMasthead; `preview` renders the compact block
   * the editor's narrow Issue column uses. The title, summary, status and topics
   * are the same implementation in both variants.
   */
  variant?: 'page' | 'preview';
  /** Public kicker above the title. The preview variant does not render one. */
  eyebrow?: ReactNode;
  /** Public masthead plate icon. Defaults to the bulletin icon. */
  icon?: LucideIcon;
  className?: string;
};

/**
 * The one bulletin issue header.
 *
 * The public detail page and the editor's Issue preview used to carry separate
 * copies of the same masthead: title, summary, status and topic chips. That is
 * how a preview could print a different summary crop, lose the status row, or
 * drift from the page's heading hierarchy. Both surfaces render this component
 * now; only the variant changes, and the public 220-character summary crop
 * comes from the same `buildNewsletterCardExcerpt` call in both.
 */
export function NewsletterIssueHeader({
  title,
  dateLabel,
  description,
  topics,
  issue,
  variant = 'page',
  eyebrow,
  icon,
  className,
}: NewsletterIssueHeaderProps) {
  const summary = buildNewsletterCardExcerpt(description);

  if (variant === 'preview') {
    return (
      <div className={cn('civic-page border-b border-border pb-4', className)}>
        <NewsletterIssueStatus dateLabel={dateLabel} issue={issue} />
        <h3 className="mt-2 font-display text-2xl font-semibold leading-snug tracking-[-0.02em]">
          {title}
        </h3>
        {summary ? (
          <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{summary}</p>
        ) : null}
        <NewsletterTopicPills topics={topics} variant="preview" />
      </div>
    );
  }

  return (
    <PageMasthead
      eyebrow={eyebrow ?? ''}
      icon={icon ?? Newspaper}
      title={<h1 className={MASTHEAD_TITLE}>{title}</h1>}
      intro={summary ? <p className={MASTHEAD_INTRO}>{summary}</p> : undefined}
      meta={
        <div className="space-y-3">
          <NewsletterIssueStatus dateLabel={dateLabel} issue={issue} />
          <NewsletterTopicPills topics={topics} />
        </div>
      }
      className={className}
    />
  );
}
