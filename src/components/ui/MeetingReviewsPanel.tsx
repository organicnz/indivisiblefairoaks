import { Calendar, CheckCircle2, ChevronRight, FileSpreadsheet, FolderOpen } from 'lucide-react';
import {
  ARCHIVE_HREF,
  MEETING_REVIEWS,
  type MeetingReview,
} from '@/components/ui/meeting-materials-data';

type MeetingReviewsPanelProps = {
  selectedReview: MeetingReview;
  onSelectReview: (review: MeetingReview) => void;
};

/** The meeting-reviews tab: chapter meeting selector and selected recap. */
export function MeetingReviewsPanel({ selectedReview, onSelectReview }: MeetingReviewsPanelProps) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left: Meeting list selector */}
      <div className="lg:col-span-5 space-y-3">
        <p className="civic-section-index px-1">Select Chapter Meeting</p>
        {MEETING_REVIEWS.map((review) => {
          const isSelected = selectedReview.id === review.id;
          return (
            <button
              key={review.id}
              type="button"
              onClick={() => onSelectReview(review)}
              className={`w-full cursor-pointer border p-4 text-left transition-colors ${
                isSelected
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border bg-surface-card text-foreground hover:bg-surface-muted/60'
              }`}
            >
              <div className="flex items-center justify-between text-xs font-bold text-muted-foreground dark:text-ink-on-dark mb-1">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar size={13} className="text-accent-gold" />
                  {review.date}
                </span>
                <span className="border border-border bg-surface-muted px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em]">
                  Recap
                </span>
              </div>
              <h3 className="font-bold text-sm text-foreground dark:text-white line-clamp-1">
                {review.title}
              </h3>
              <p className="text-xs text-muted-foreground dark:text-ink-on-dark mt-1 line-clamp-2">
                {review.summary}
              </p>
            </button>
          );
        })}

        {/* Legacy archive link */}
        <a
          href={ARCHIVE_HREF}
          className="group mt-4 flex items-center justify-between border border-border bg-surface-card p-4 text-xs font-bold text-foreground transition-colors hover:border-primary/50 hover:bg-surface-muted/40"
        >
          <div className="flex items-center gap-2.5">
            <FolderOpen size={16} className="text-accent-gold" />
            <span>Browse Full Meeting Minutes &amp; Archive</span>
          </div>
          <ChevronRight
            size={14}
            className="text-muted-foreground group-hover:text-primary transition-colors"
          />
        </a>
      </div>

      {/* Right: Selected Meeting Deep Dive */}
      <div className="civic-panel space-y-5 p-5 lg:col-span-7">
        <div className="border-b border-border pb-4">
          <div className="flex items-center gap-2 text-xs font-bold text-primary-ink dark:text-primary-on-dark-muted uppercase tracking-wider mb-2">
            <Calendar size={14} />
            <span>{selectedReview.date}</span>
            <span>•</span>
            <span>{selectedReview.location}</span>
          </div>
          <h3 className="font-display text-2xl font-semibold tracking-[-0.02em]">
            {selectedReview.title}
          </h3>
          <p className="site-measure text-sm text-muted-foreground dark:text-ink-on-dark mt-2 leading-relaxed">
            {selectedReview.summary}
          </p>
        </div>

        {/* Key Discussion Points */}
        <div className="space-y-3">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-primary-ink dark:text-accent-gold">
            <CheckCircle2 size={14} />
            Key Motions &amp; Discussion Points
          </p>
          <ul className="space-y-2">
            {selectedReview.keyPoints.map((point) => (
              <li
                key={point}
                className="flex items-start gap-2 text-xs sm:text-sm text-foreground/90 dark:text-ink-on-dark"
              >
                <ChevronRight size={14} className="text-primary mt-0.5 shrink-0" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Action Items */}
        <div className="space-y-3 pt-2">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-secondary-ink dark:text-primary-on-dark-muted">
            <FileSpreadsheet size={14} />
            Next Steps &amp; Member Action Items
          </p>
          <ul className="space-y-2">
            {selectedReview.actionItems.map((item) => (
              <li
                key={item}
                className="flex items-start gap-2 text-xs sm:text-sm text-foreground/90 dark:text-ink-on-dark"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-accent-gold mt-2 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* Action Bar */}
        <div className="pt-4 border-t border-border flex flex-wrap items-center justify-between gap-3">
          <span className="text-xs text-muted-foreground dark:text-ink-muted-on-dark">
            Official records maintained by the Steering Committee
          </span>
          <a
            href={ARCHIVE_HREF}
            className="inline-flex min-h-11 items-center gap-1.5 border border-primary bg-primary px-4 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white transition-colors hover:bg-primary-dark"
          >
            <FolderOpen size={14} />
            <span>Browse Archive</span>
          </a>
        </div>
      </div>
    </div>
  );
}
