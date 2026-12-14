import { NewsFieldHeader } from '@/components/admin/news/NewsFieldHeader';
import { NEWSLETTER_LIMITS } from '@/lib/newsletters';

type NewsletterDateLabelFieldProps = {
  dateLabel: string;
  onChange: (value: string) => void;
};

/** The issue label printed above the bulletin title. */
export function NewsletterDateLabelField({ dateLabel, onChange }: NewsletterDateLabelFieldProps) {
  return (
    <div>
      <NewsFieldHeader label="Issue / date label" htmlFor="civic-news-date-label" required />
      <input
        id="civic-news-date-label"
        type="text"
        value={dateLabel}
        onChange={(event) => onChange(event.target.value)}
        maxLength={NEWSLETTER_LIMITS.dateLabel}
        placeholder="e.g. July 2026"
        required
        className="min-h-10 w-full rounded-sm border border-border bg-background px-3 py-2 text-sm font-medium transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
      <p className="mt-1 text-[10px] leading-relaxed text-muted-foreground">
        Printed above the title in the public archive.
      </p>
    </div>
  );
}
