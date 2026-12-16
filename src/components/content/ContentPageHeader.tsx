import type { ReactNode } from 'react';
import { DataPoint } from '@/components/ui/DataPoint';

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

  return (
    <div className="flex flex-col mb-12">
      <h1 className="mb-4 font-display text-4xl font-semibold leading-[1.02] tracking-[-0.04em] text-foreground md:text-5xl">
        {title}
      </h1>
      <div className="h-2 w-24 bg-primary dark:bg-primary-bright" />
      {showMetaRow && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          {showPublishedDate && createdAt ? (
            <time dateTime={createdAt} className="civic-meta">
              <DataPoint as="span" name="content.published_prefix" initialData={dataPoints}>
                Published
              </DataPoint>{' '}
              {new Date(createdAt).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </time>
          ) : null}
          {actions}
        </div>
      )}
    </div>
  );
}
