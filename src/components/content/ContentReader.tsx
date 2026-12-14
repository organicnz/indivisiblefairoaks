import type { ReactNode } from 'react';
import { ContentBackLink } from '@/components/content/ContentBackLink';
import { ContentPageHeader } from '@/components/content/ContentPageHeader';
import { EditorialBody } from '@/components/editorial/EditorialBody';
import { cn } from '@/lib/utils';

type ContentReaderProps = {
  title: string;
  createdAt: string | null;
  dataPoints: Record<string, string>;
  body: string;
  /** Articles get the published date and the back link; pages do not. */
  isArticle: boolean;
  /** The author's hero, or the preview's own failed-image-aware frame. */
  hero?: ReactNode;
  /** The public CMS page is an edit target; the draft preview is not. */
  visualEditRoot?: boolean;
  className?: string;
};

/**
 * The one article reader for a content row.
 *
 * `/slug`, the draft preview and any future surface render the title block,
 * the reserved hero area, the shared block reader and the back link here.
 * Type modules decide whether the article chrome appears; they do not copy the
 * reading layout. A hero stays a prop because the public page uses next/image
 * while the portal preview uses a plain image with its own error fallback.
 */
export function ContentReader({
  title,
  createdAt,
  dataPoints,
  body,
  isArticle,
  hero,
  visualEditRoot = false,
  className,
}: ContentReaderProps) {
  return (
    <div className={cn('site-shell site-shell--prose', className)}>
      <ContentPageHeader
        title={title}
        createdAt={createdAt}
        dataPoints={dataPoints}
        showPublishedDate={isArticle}
      />

      {hero}

      <EditorialBody body={body} visualEditRoot={visualEditRoot} />

      {isArticle ? <ContentBackLink dataPoints={dataPoints} /> : null}
    </div>
  );
}
