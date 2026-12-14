import type { RefObject } from 'react';
import { NewsFieldHeader } from '@/components/admin/news/NewsFieldHeader';
import { NEWSLETTER_LIMITS } from '@/lib/newsletters';

type NewsletterTitleFieldProps = {
  title: string;
  inputRef: RefObject<HTMLInputElement | null>;
  onChange: (value: string) => void;
};

/** The bulletin title and its shared length budget. */
export function NewsletterTitleField({ title, inputRef, onChange }: NewsletterTitleFieldProps) {
  return (
    <div>
      <NewsFieldHeader
        label="Bulletin title"
        htmlFor="civic-news-title"
        required
        count={`${title.length}/${NEWSLETTER_LIMITS.title}`}
      />
      <input
        ref={inputRef}
        id="civic-news-title"
        type="text"
        value={title}
        onChange={(event) => onChange(event.target.value)}
        maxLength={NEWSLETTER_LIMITS.title}
        placeholder="e.g. Summer Action Bulletin & Town Hall Recap"
        required
        className="min-h-11 w-full rounded-sm border border-border bg-background px-3.5 py-2.5 text-sm font-semibold transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
      />
    </div>
  );
}
