'use client';

import { useState } from 'react';
import { ContentBackLink } from '@/components/content/ContentBackLink';
import { ContentPageHeader } from '@/components/content/ContentPageHeader';
import { EditorialBody } from '@/components/editorial/EditorialBody';
import { contentTypeModule } from '../index';
import type { ContentTypeReader } from '../types';
import type { ContentPreviewInput } from './types';

interface ContentReaderPreviewProps {
  input: ContentPreviewInput;
  reader: ContentTypeReader;
}

/**
 * The public reader for a content row, shared by every content-type preview.
 *
 * The type module decides whether the article row appears; the visual markup
 * is the same one `src/app/[slug]/page.tsx` uses, so a preview cannot become a
 * different document from the one the author ships.
 */
export function ContentReaderPreview({ input, reader }: ContentReaderPreviewProps) {
  // `next/image` is deliberately not used here. This renders inside a portal
  // over a document that is not ours to route, and the public page's own 16/9
  // frame is reproduced with a plain box so the two agree on reserved space —
  // which is the property that actually matters for a preview, since a hero
  // that reflows differently is exactly what the author is checking for.
  //
  // Which URL failed to load, not a boolean. A boolean has to be reset when the
  // author picks a different image, and the reset belongs in an effect keyed on
  // that URL — which is exactly the dependency an effect can silently drop.
  // Storing the URL instead makes "this image is broken" a derived value that
  // cannot go stale, and removes the effect entirely.
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const showHero = Boolean(input.featuredImage) && failedFor !== input.featuredImage;
  const typeModule = contentTypeModule(input.previewKey);
  const untitledLabel = `Untitled ${typeModule.singular}`;

  return (
    <div className="site-shell site-shell--prose py-12">
      <ContentPageHeader
        title={input.title || untitledLabel}
        createdAt={input.createdAt}
        dataPoints={{}}
        showPublishedDate={reader === 'article'}
      />

      {showHero && (
        <div className="mb-12 aspect-[16/9] w-full overflow-hidden rounded-3xl bg-surface-muted shadow-lg">
          {/* biome-ignore lint/performance/noImgElement: mirrors the public hero frame; a CMS upload has no intrinsic size and the reserved aspect box is what keeps the two layouts in agreement */}
          <img
            src={input.featuredImage}
            alt=""
            className="h-full w-full object-cover"
            onError={() => setFailedFor(input.featuredImage)}
          />
        </div>
      )}

      <EditorialBody body={input.body} />

      {reader === 'article' && <ContentBackLink dataPoints={{}} />}
    </div>
  );
}
