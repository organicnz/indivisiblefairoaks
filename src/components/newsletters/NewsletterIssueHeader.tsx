import { type LucideIcon, Newspaper } from 'lucide-react';
import type { ReactNode } from 'react';
import { MASTHEAD_INTRO, MASTHEAD_TITLE, PageMasthead } from '@/components/layout/PageMasthead';
import { NewsletterIssueStatus } from '@/components/newsletters/NewsletterIssueStatus';
import { NewsletterTopicPills } from '@/components/newsletters/NewsletterTopicPills';
import { buildNewsletterCardExcerpt } from '@/lib/news-text';
import type { NewsletterIssuePresentation } from '@/lib/newsletter-presentation';
import { cn } from '@/lib/utils';

type HeaderVariant = 'page' | 'preview';

type NewsletterIssueHeaderProps = {
  title: string;
  dateLabel: string;
  description?: string | null;
  topics?: readonly string[] | null;
  /** The one issue presentation, computed by the surface from the record. */
  issue: NewsletterIssuePresentation;
  /**
   * `page` adds the public PageMasthead chrome around the shared content;
   * `preview` renders the same content in the editor's narrow Issue column.
   */
  variant?: HeaderVariant;
  /** Public kicker above the content. The preview variant does not render one. */
  eyebrow?: ReactNode;
  /** Public masthead plate icon. Defaults to the bulletin icon. */
  icon?: LucideIcon;
  className?: string;
};

type IssueHeaderContentProps = {
  title: string;
  dateLabel: string;
  summary: string;
  topics?: readonly string[] | null;
  issue: NewsletterIssuePresentation;
  variant: HeaderVariant;
};

/**
 * The one masthead content composition: status, title, 220-character summary
 * and topics, in that order, for both readers.
 *
 * The two variants differ only in typography and spacing. They do not own
 * separate status, crop or topic markup, so the public page and the editor's
 * Issue preview cannot drift apart. The order is the preview's current order;
 * the public page keeps its chrome from `PageMasthead` above this block.
 */
function IssueHeaderContent({
  title,
  dateLabel,
  summary,
  topics,
  issue,
  variant,
}: IssueHeaderContentProps) {
  const page = variant === 'page';
  const Heading = page ? 'h1' : 'h3';

  return (
    <>
      <NewsletterIssueStatus dateLabel={dateLabel} issue={issue} />
      <Heading
        className={
          page
            ? cn('mt-5', MASTHEAD_TITLE)
            : 'mt-2 font-display text-2xl font-semibold leading-snug tracking-[-0.02em]'
        }
      >
        {title}
      </Heading>
      {summary ? (
        <div className={page ? 'mt-6 border-l-2 border-accent pl-4 sm:pl-5' : 'mt-2'}>
          <p className={page ? MASTHEAD_INTRO : 'text-sm leading-relaxed text-muted-foreground'}>
            {summary}
          </p>
        </div>
      ) : null}
      <NewsletterTopicPills
        topics={topics}
        variant={page ? 'card' : 'preview'}
        className={page ? 'mt-6' : undefined}
      />
    </>
  );
}

/**
 * The one bulletin issue header.
 *
 * The public detail page and the editor's Issue preview render the same
 * `IssueHeaderContent`; only the page chrome around it differs. The public
 * 220-character summary crop is computed once here and passed into that
 * composition, so neither surface can print a different summary.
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
  const content = (
    <IssueHeaderContent
      title={title}
      dateLabel={dateLabel}
      summary={summary}
      topics={topics}
      issue={issue}
      variant={variant}
    />
  );

  if (variant === 'preview') {
    return <div className={cn('civic-page border-b border-border pb-4', className)}>{content}</div>;
  }

  return (
    <PageMasthead
      eyebrow={eyebrow ?? ''}
      icon={icon ?? Newspaper}
      title={content}
      className={className}
    />
  );
}
