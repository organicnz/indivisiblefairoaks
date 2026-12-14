import { RotateCcw } from 'lucide-react';
import { NewsFieldHeader } from '@/components/admin/news/NewsFieldHeader';
import { NEWSLETTER_LIMITS, slugifyNewsletter } from '@/lib/newsletters';

type NewsletterSlugFieldProps = {
  title: string;
  slug: string;
  onChange: (value: string) => void;
};

/**
 * The public identifier, its generate action and its normalise-on-blur rule.
 *
 * The field owns the derivation from the title, so the title field does not
 * need to know how a slug is made and the modal cannot grow a second copy.
 */
export function NewsletterSlugField({ title, slug, onChange }: NewsletterSlugFieldProps) {
  const storedSlug = slugifyNewsletter(slug) || slugifyNewsletter(title) || 'auto-generated';

  return (
    <div>
      <NewsFieldHeader label="Public identifier" htmlFor="civic-news-slug" />
      <div className="flex items-center gap-2">
        <input
          id="civic-news-slug"
          type="text"
          value={slug}
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => {
            const normalized = slugifyNewsletter(slug);
            if (normalized && normalized !== slug) onChange(normalized);
          }}
          maxLength={NEWSLETTER_LIMITS.slug}
          placeholder="auto-generated-from-title"
          aria-describedby="civic-news-slug-help"
          className="min-h-10 w-full rounded-sm border border-border bg-background px-3 py-2 font-mono text-xs transition-colors focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <button
          type="button"
          onClick={() => onChange(slugifyNewsletter(title))}
          title="Generate the slug from the title"
          aria-label="Generate the public identifier from the title"
          className="inline-flex size-10 shrink-0 items-center justify-center rounded-sm border border-border bg-background text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <RotateCcw size={14} aria-hidden="true" />
        </button>
      </div>
      <p id="civic-news-slug-help" className="mt-1 truncate text-[10px] text-muted-foreground">
        Stored identifier: <span className="font-mono">{storedSlug}</span>
      </p>
    </div>
  );
}
