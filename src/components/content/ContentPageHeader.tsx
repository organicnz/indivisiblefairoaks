import type { ReactNode } from 'react';
import { DataPoint } from '@/components/ui/DataPoint';
import { formatNewsDate } from '@/lib/news-date';

type ContentPageHeaderProps = {
  title: string;
  createdAt: string | null;
  dataPoints: Record<string, string>;
  showPublishedDate?: boolean;
  /** Reader actions such as sharing the canonical article URL. */
  actions?: ReactNode;
};

export function ContentPageHeader({
  title,
  createdAt,
  dataPoints,
  showPublishedDate = false,
  actions,
}: ContentPageHeaderProps) {
  // Actions own the meta row even when a caller intentionally hides the date.
  const showMetaRow = Boolean(actions || (showPublishedDate && createdAt));
  // Invalid dates keep the browser's historical "Invalid Date" label; the
  // shared formatter returns null so each surface owns its fallback copy.
  const publishedDate =
    showPublishedDate && createdAt ? (formatNewsDate(createdAt, 'long') ?? 'Invalid Date') : null;

  return (
    <div className="flex flex-col mb-12">
      <h1 className="mb-4 font-display text-4xl font-semibold leading-[1.02] tracking-[-0.04em] text-foreground md:text-5xl">
        {title}
      </h1>
      <div className="h-2 w-24 bg-primary dark:bg-primary-bright" />
      {showMetaRow && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {publishedDate ? (
            <time dateTime={createdAt ?? undefined} className="civic-meta">
              <DataPoint as="span" name="content.published_prefix" initialData={dataPoints}>
                Published
              </DataPoint>{' '}
              {publishedDate}
            </time>
          ) : null}
          {actions}
        </div>
      )}
    </div>
  );
}
