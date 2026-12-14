'use client';

import { CalendarClock, Check, Eye } from 'lucide-react';
import { useState } from 'react';
import { NewsletterCardBody } from '@/components/newsletters/NewsletterCardBody';
import { NewsletterCardFooter } from '@/components/newsletters/NewsletterCardFooter';
import { NewsletterIssueBody } from '@/components/newsletters/NewsletterIssueBody';
import { NewsletterIssueStatus } from '@/components/newsletters/NewsletterIssueStatus';
import { NewsletterTopicPills } from '@/components/newsletters/NewsletterTopicPills';
import { NEWSLETTER_CARD_COPY } from '@/components/newsletters/newsletter-card-copy';
import { buildNewsletterCardExcerpt } from '@/lib/news-text';
import { cn } from '@/lib/utils';
import type { PreviewRendererProps } from './types';

type PreviewView = 'card' | 'issue';

/**
 * The bulletin preview: the public archive card and the issue reader.
 *
 * The archive card was the only preview for a long time, even after bulletins
 * gained a full issue page. An author could write headings, images and buttons
 * into the issue body and never see them as a reader would. Both views render
 * the same components the public surfaces do; the toggle changes which public
 * artifact is on screen, not how it is rendered.
 */
export function NewsletterPreview({ input }: PreviewRendererProps) {
  const [view, setView] = useState<PreviewView>('card');
  if (input.previewKey !== 'newsletter') return null;

  const { dateLabel, title, description, body, pdfUrl, archiveUrl, topics, scheduled, query } =
    input;
  const isCard = view === 'card';
  // The public masthead prints this same crop, so the preview cannot show a
  // summary the page will cut at a different word.
  const cardDescription = buildNewsletterCardExcerpt(description);

  return (
    <aside
      aria-label={isCard ? 'Public archive preview' : 'Public issue preview'}
      className="border-t border-border bg-surface-muted/30 p-5 sm:p-6 lg:border-l lg:border-t-0"
    >
      <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.18em] text-muted-foreground">
        <Eye size={14} aria-hidden="true" />
        {isCard ? 'Public card preview' : 'Public issue preview'}
      </div>

      <div
        role="group"
        aria-label="Preview view"
        className="mt-3 grid grid-cols-2 gap-0.5 border border-border bg-surface-card p-0.5"
      >
        <button
          type="button"
          data-testid="newsletter-preview-card"
          aria-pressed={isCard}
          onClick={() => setView('card')}
          className={cn(
            'min-h-8 text-[10px] font-bold uppercase tracking-[0.12em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            isCard
              ? 'bg-secondary text-white'
              : 'text-muted-foreground hover:bg-surface-muted hover:text-foreground'
          )}
        >
          Archive card
        </button>
        <button
          type="button"
          data-testid="newsletter-preview-issue"
          aria-pressed={!isCard}
          onClick={() => setView('issue')}
          className={cn(
            'min-h-8 text-[10px] font-bold uppercase tracking-[0.12em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            !isCard
              ? 'bg-secondary text-white'
              : 'text-muted-foreground hover:bg-surface-muted hover:text-foreground'
          )}
        >
          Issue
        </button>
      </div>

      {isCard ? (
        <div className="mt-3 border border-border bg-surface-card p-5 shadow-xs">
          <NewsletterCardBody
            dateLabel={dateLabel || NEWSLETTER_CARD_COPY.dateFallback}
            title={title || NEWSLETTER_CARD_COPY.titleFallback}
            description={description}
            descriptionFallback={NEWSLETTER_CARD_COPY.descriptionFallback}
            topics={topics}
            query={query}
          />
          <NewsletterCardFooter body={body} pdfUrl={pdfUrl} archiveUrl={archiveUrl} />
        </div>
      ) : (
        <div data-testid="newsletter-issue-preview" className="mt-3 space-y-3">
          <div className="civic-page border-b border-border pb-4">
            <NewsletterIssueStatus
              dateLabel={dateLabel || NEWSLETTER_CARD_COPY.dateFallback}
              body={body}
              pdfUrl={pdfUrl}
              archiveUrl={archiveUrl}
            />
            <h3 className="mt-2 font-display text-2xl font-semibold leading-snug tracking-[-0.02em]">
              {title || NEWSLETTER_CARD_COPY.titleFallback}
            </h3>
            {cardDescription ? (
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {cardDescription}
              </p>
            ) : null}
            <NewsletterTopicPills topics={topics} variant="preview" />
          </div>

          <NewsletterIssueBody
            variant="preview"
            description={description}
            body={body}
            pdfUrl={pdfUrl}
            archiveUrl={archiveUrl}
          />
        </div>
      )}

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
          {isCard ? (
            <>
              This is the card readers see at{' '}
              <span className="font-mono text-[10px]">/newsletters</span>. It uses the same fields
              the public archive renders. The full issue opens at{' '}
              <span className="font-mono text-[10px]">/newsletters/[slug]</span>.
            </>
          ) : (
            <>
              This is the issue body readers see at{' '}
              <span className="font-mono text-[10px]">/newsletters/[slug]</span>. The public page
              adds the bulletin masthead and the file links below the issue.
            </>
          )}
        </p>
      </div>
    </aside>
  );
}
