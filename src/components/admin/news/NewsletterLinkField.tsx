import { Archive, FileText } from 'lucide-react';
import type { ComponentType } from 'react';
import { NEWSLETTER_LIMITS, newsletterUrlError } from '@/lib/newsletters';
import { cn } from '@/lib/utils';
import { NewsFieldHeader } from './NewsFieldHeader';

type NewsletterLinkFieldName = 'pdf' | 'archive';

type LinkFieldConfig = {
  label: string;
  id: string;
  placeholder: string;
  help: string;
  icon: ComponentType<{ size?: number; className?: string }>;
};

const LINK_FIELDS: Record<NewsletterLinkFieldName, LinkFieldConfig> = {
  pdf: {
    label: 'PDF link',
    id: 'civic-news-pdf-url',
    placeholder: 'https://…/bulletin.pdf',
    help: 'Optional. A direct, durable PDF address.',
    icon: FileText,
  },
  archive: {
    label: 'Archive link',
    id: 'civic-news-archive-url',
    placeholder: 'https://…/archive/issue',
    help: 'Optional. An existing campaign or email archive page.',
    icon: Archive,
  },
};

type NewsletterLinkFieldProps = {
  field: NewsletterLinkFieldName;
  value: string;
  onChange: (value: string) => void;
};

/**
 * The optional PDF and archive links on a bulletin.
 *
 * Both fields carried the same label header, leading icon, URL input and help
 * line, and only their copy and icon differed. The config owns each field's
 * id, placeholder and help text so the input and its description cannot drift
 * apart; the marker on the wrapper lets the tests pin each field separately.
 */
export function NewsletterLinkField({ field, value, onChange }: NewsletterLinkFieldProps) {
  const config = LINK_FIELDS[field];
  const Icon = config.icon;
  const error = newsletterUrlError(value);
  const errorId = `${config.id}-error`;
  const describedBy = error ? `${errorId} ${config.id}-help` : `${config.id}-help`;

  return (
    <div data-testid="newsletter-link-field" data-field={field}>
      <NewsFieldHeader label={config.label} htmlFor={config.id} />
      <div className="relative">
        <Icon
          size={14}
          aria-hidden="true"
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
        />
        <input
          id={config.id}
          type="url"
          inputMode="url"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={NEWSLETTER_LIMITS.url}
          placeholder={config.placeholder}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'min-h-10 w-full rounded-sm border bg-background py-2 pl-9 pr-3 text-xs font-medium transition-colors focus:outline-none focus:ring-2',
            error
              ? 'border-rose-400 focus:border-rose-500 focus:ring-rose-200'
              : 'border-border focus:border-primary focus:ring-primary/30'
          )}
        />
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-[10px] font-semibold text-rose-600">
          {error}
        </p>
      ) : null}
      <p
        id={`${config.id}-help`}
        className="mt-1 text-[10px] leading-relaxed text-muted-foreground"
      >
        {config.help}
      </p>
    </div>
  );
}
