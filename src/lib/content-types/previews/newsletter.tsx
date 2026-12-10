import { CalendarClock, Check, Eye } from 'lucide-react';
import { NewsletterCardBody } from '@/components/newsletters/NewsletterCardBody';
import { NewsletterCardFooter } from '@/components/newsletters/NewsletterCardFooter';
import { NEWSLETTER_CARD_COPY } from '@/components/newsletters/newsletter-card-copy';
import type { PreviewRendererProps } from './types';

/**
 * The bulletin archive card.
 *
 * This is the card readers see at `/newsletters`, not the full issue reader.
 * It renders the same body and footer components as the public archive card;
 * only the title destination and the admin controls are omitted.
 */
export function NewsletterPreview({ input }: PreviewRendererProps) {
  if (input.previewKey !== 'newsletter') return null;

  const { dateLabel, title, description, body, pdfUrl, archiveUrl, topics, scheduled } = input;

  return (
    <aside
      aria-label="Public archive preview"
      className="border-t border-border bg-surface-muted/30 p-5 sm:p-6 lg:border-l lg:border-t-0"
    >
      <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-muted-foreground">
        <Eye size={14} aria-hidden="true" />
        Public card preview
      </div>
      <div className="mt-3 border border-border bg-surface-card p-5 shadow-xs">
        <NewsletterCardBody
          dateLabel={dateLabel || NEWSLETTER_CARD_COPY.dateFallback}
          title={title || NEWSLETTER_CARD_COPY.titleFallback}
          description={description}
          descriptionFallback={NEWSLETTER_CARD_COPY.descriptionFallback}
          topics={topics}
        />
        <NewsletterCardFooter body={body} pdfUrl={pdfUrl} archiveUrl={archiveUrl} />
      </div>

      <div className="mt-4 space-y-2 text-[11px] leading-relaxed text-muted-foreground">
        <p className="inline-flex items-center gap-1.5 font-bold text-foreground">
          {scheduled ? (
            <>
              <CalendarClock size={13} aria-hidden="true" />
              Scheduled
            </>
          ) : (
            <>
              <Check size={13} aria-hidden="true" />
              Publishes now
            </>
          )}
        </p>
        <p>
          This is the card readers see at{' '}
          <span className="font-mono text-[10px]">/newsletters</span>. It uses the same fields the
          public archive renders. The full issue opens at{' '}
          <span className="font-mono text-[10px]">/newsletters/[slug]</span>.
        </p>
      </div>
    </aside>
  );
}
