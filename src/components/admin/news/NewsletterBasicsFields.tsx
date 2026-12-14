import type { RefObject } from 'react';
import { NewsletterDateLabelField } from '@/components/admin/news/NewsletterDateLabelField';
import { NewsletterSlugField } from '@/components/admin/news/NewsletterSlugField';
import { NewsletterTitleField } from '@/components/admin/news/NewsletterTitleField';

type NewsletterBasicsFieldsProps = {
  title: string;
  slug: string;
  dateLabel: string;
  titleInputRef: RefObject<HTMLInputElement | null>;
  onTitleChange: (value: string) => void;
  onSlugChange: (value: string) => void;
  onDateLabelChange: (value: string) => void;
};

/**
 * The bulletin identity fields as a group.
 *
 * The group only lays out the three named fields. Title, public identifier and
 * issue label each own their markup, limits and derivation, so they can be
 * rendered and tested one at a time.
 */
export function NewsletterBasicsFields({
  title,
  slug,
  dateLabel,
  titleInputRef,
  onTitleChange,
  onSlugChange,
  onDateLabelChange,
}: NewsletterBasicsFieldsProps) {
  return (
    <>
      <NewsletterTitleField title={title} inputRef={titleInputRef} onChange={onTitleChange} />
      <div className="grid gap-4 sm:grid-cols-2">
        <NewsletterSlugField title={title} slug={slug} onChange={onSlugChange} />
        <NewsletterDateLabelField dateLabel={dateLabel} onChange={onDateLabelChange} />
      </div>
    </>
  );
}
