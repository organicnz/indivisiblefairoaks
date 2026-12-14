import { MASTHEAD_INTRO } from '@/components/layout/PageMasthead';
import { HighlightedText } from '@/components/ui/HighlightedText';
import { buildNewsletterCardExcerpt } from '@/lib/news-text';
import { cn } from '@/lib/utils';

type NewsletterSummaryVariant = 'card' | 'admin' | 'masthead' | 'preview' | 'callout';

type NewsletterSummaryProps = {
  text?: string | null;
  /** Copy used only when `text` has no visible crop, such as the callout prompt. */
  fallback?: string;
  query?: string;
  /** The surface's presentation. The crop and typography stay in this module. */
  variant: NewsletterSummaryVariant;
};

const SUMMARY_STYLES: Record<
  NewsletterSummaryVariant,
  { className: string; wrapperClassName?: string; testId: string }
> = {
  card: {
    className: 'text-xs leading-relaxed text-muted-foreground dark:text-ink-on-dark',
    testId: 'newsletter-card-description',
  },
  admin: {
    className: 'text-xs leading-relaxed text-muted-foreground dark:text-ink-on-dark',
    testId: 'newsletter-card-description',
  },
  masthead: {
    className: MASTHEAD_INTRO,
    wrapperClassName: 'mt-6 border-l-2 border-accent pl-4 sm:pl-5',
    testId: 'newsletter-summary',
  },
  preview: {
    className: 'text-sm leading-relaxed text-muted-foreground',
    wrapperClassName: 'mt-2',
    testId: 'newsletter-summary',
  },
  callout: {
    className: 'mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground dark:text-ink-on-dark',
    testId: 'newsletter-summary',
  },
};

/**
 * The one rendered bulletin summary.
 *
 * The public archive card, the admin bulletin row, the public masthead, the
 * editor's Issue preview and the `/news` callout all print the same
 * 220-character crop. The crop itself lives in `buildNewsletterCardExcerpt`;
 * this component owns the paragraph, the search highlight, the `break-words`
 * guard and every surface's typography through a closed variant map. A caller
 * cannot add a visual clamp or choose a second crop length.
 */
export function NewsletterSummary({ text, fallback, query, variant }: NewsletterSummaryProps) {
  // Choose the fallback after the crop, not before it. `buildNewsletterCardExcerpt`
  // strips invisible characters, so a description of only U+200B crops to empty
  // even though `trim()` considers it nonblank. The callout must still offer
  // its open prompt in that case.
  const excerpt =
    buildNewsletterCardExcerpt(text, { query }) ||
    (fallback ? buildNewsletterCardExcerpt(fallback) : '');
  if (!excerpt) return null;

  const styles = SUMMARY_STYLES[variant];
  const paragraph = (
    <p data-testid={styles.testId} className={cn('break-words', styles.className)}>
      <HighlightedText text={excerpt} query={query} />
    </p>
  );

  return styles.wrapperClassName ? (
    <div className={styles.wrapperClassName}>{paragraph}</div>
  ) : (
    paragraph
  );
}
