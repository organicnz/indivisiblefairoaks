import { Archive, CalendarClock, Check, Eye, FileText } from 'lucide-react';
import { NewsletterTopicPills } from '@/components/newsletters/NewsletterTopicPills';
import type { PreviewRendererProps } from './types';

/**
 * The bulletin archive card.
 *
 * This is the card readers see at `/newsletters`, not the full issue reader.
 * The markup and classes match the previous archive-card preview exactly; only
 * the entry point moved into the shared preview registry.
 */
export function NewsletterPreview({ input }: PreviewRendererProps) {
  if (input.previewKey !== 'newsletter') return null;

  const { dateLabel, title, description, body, pdfUrl, archiveUrl, topics, scheduled } = input;
  const hasExternalCopy = Boolean(pdfUrl.trim() || archiveUrl.trim());
  const hasFullIssue = Boolean(hasExternalCopy || body.trim());
  const destinationLabel = hasExternalCopy
    ? 'PDF / archive link'
    : body.trim()
      ? 'Full text on site'
      : 'On-site issue';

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
        <div className="flex items-center justify-between gap-3">
          <span className="text-[11px] font-bold uppercase tracking-wider text-primary-ink dark:text-accent-gold">
            {dateLabel || 'Issue date'}
          </span>
          <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Chapter bulletin
          </span>
        </div>
        <h3 className="mt-3 font-display text-2xl font-semibold leading-snug tracking-[-0.02em]">
          {title || 'Bulletin title'}
        </h3>
        <p className="mt-2 line-clamp-6 text-xs leading-relaxed text-muted-foreground">
          {description || 'A short summary of this bulletin will appear here.'}
        </p>
        <NewsletterTopicPills topics={topics} variant="preview" />
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-border pt-3 text-[10px] font-bold text-muted-foreground">
          <span>{hasFullIssue ? 'Read full issue' : 'Read summary'}</span>
          <span className="inline-flex items-center gap-1.5">
            {archiveUrl.trim() ? <Archive size={11} aria-hidden="true" /> : null}
            {pdfUrl.trim() ? <FileText size={11} aria-hidden="true" /> : null}
            {destinationLabel}
          </span>
        </div>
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
