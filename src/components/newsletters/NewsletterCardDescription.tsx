import { HighlightedText } from '@/components/ui/HighlightedText';
import { buildNewsletterCardExcerpt } from '@/lib/news-text';

type NewsletterCardDescriptionProps = {
  text?: string | null;
  fallback?: string;
  query?: string;
};

/**
 * The one rendered summary on the archive card, the editor preview and the
 * admin bulletin row.
 *
 * The crop lives in `buildNewsletterCardExcerpt`; this component owns the
 * paragraph and its typography so a caller cannot re-introduce a visual clamp
 * or a different excerpt length on one surface. `break-words` keeps an
 * unbroken 220-character token, such as a URL, inside the card column.
 */
export function NewsletterCardDescription({
  text,
  fallback,
  query,
}: NewsletterCardDescriptionProps) {
  const excerpt = buildNewsletterCardExcerpt(text?.trim() ? text : fallback, { query });
  if (!excerpt) return null;

  return (
    <p
      data-testid="newsletter-card-description"
      className="break-words text-xs leading-relaxed text-muted-foreground dark:text-ink-on-dark"
    >
      <HighlightedText text={excerpt} query={query} />
    </p>
  );
}
