'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { ContentBackLink } from '@/components/content/ContentBackLink';
import { ContentPageHeader } from '@/components/content/ContentPageHeader';
import { EditorialBody } from '@/components/editorial/EditorialBody';
import { contentTypeModule } from '@/lib/content-types';

interface ContentPreviewProps {
  title: string;
  body: string;
  type: string;
  featuredImage: string;
  /**
   * The row's creation time — the same field `src/app/[slug]/page.tsx` prints as
   * "Published". It is *not* `published_at`: those are different values, and a
   * preview that shows one where the public page shows the other is a preview
   * the author ships on the strength of.
   */
  createdAt: string | null;
  onClose: () => void;
}

/**
 * A full-page preview of the document as the public will see it.
 *
 * The point of a preview is that it is honest, so this renders through the
 * same `sanitizeWPContent` and the same `cw` + prose classes as
 * `src/app/[slug]/page.tsx`. A preview that styled itself differently would
 * be a lie the author ships on.
 *
 * It is a modal, not a route: the document may be unsaved, and a URL that
 * renders unsaved work is a URL that can be shared by accident.
 *
 * Built on Radix rather than a hand-rolled `role="dialog"`. That version
 * declared `aria-modal="true"` and moved focus to the close button, but trapped
 * nothing: Tab walked out of the preview and into the editor behind it, so a
 * keyboard user landed in the body of a document they believed they had left.
 * Radix gives the trap, the focus restore on close, and Escape — which is why
 * every other modal in this repo is one.
 */
export function ContentPreview({
  title,
  body,
  type,
  featuredImage,
  createdAt,
  onClose,
}: ContentPreviewProps) {
  // `next/image` is deliberately not used here. This renders inside a portal
  // over a document that is not ours to route, and the public page's own 16/9
  // frame is reproduced with a plain box so the two agree on reserved space —
  // which is the property that actually matters for a preview, since a hero
  // that reflows differently is exactly what the author is checking for.
  // Which URL failed to load, not a boolean. A boolean has to be reset when the
  // author picks a different image, and the reset belongs in an effect keyed on
  // that URL — which is exactly the dependency an effect can silently drop. Storing
  // the URL instead makes "this image is broken" a derived value that cannot go
  // stale, and removes the effect entirely.
  const [failedFor, setFailedFor] = useState<string | null>(null);
  const showHero = Boolean(featuredImage) && failedFor !== featuredImage;
  const typeModule = contentTypeModule(type);
  const untitledLabel = `Untitled ${typeModule.singular}`;

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[120] bg-secondary/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <Dialog.Content
          // The stacking scale in AGENTS.md: content sits 10 above its overlay,
          // and a modal layer clears every non-modal one. 130 is the top of the
          // scale, shared with the command palette, which cannot be open at the
          // same time as this.
          className="admin-surface fixed inset-0 z-[130] overflow-y-auto bg-surface-card focus:outline-none"
        >
          <Dialog.Title className="sr-only">Preview of {title || untitledLabel}</Dialog.Title>

          <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-surface-card/95 px-4 py-3 backdrop-blur">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <span
                className="inline-block h-2 w-2 rounded-full bg-accent-gold"
                aria-hidden="true"
              />
              Draft preview — not published
            </span>
            <Dialog.Close className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-primary">
              Close preview
            </Dialog.Close>
          </div>

          <div className="site-shell site-shell--prose py-12">
            <ContentPageHeader
              title={title || untitledLabel}
              type={type}
              createdAt={createdAt}
              dataPoints={{}}
            />

            {showHero && (
              <div className="mb-12 aspect-[16/9] w-full overflow-hidden rounded-3xl bg-surface-muted shadow-lg">
                {/* biome-ignore lint/performance/noImgElement: mirrors the public hero frame; a CMS upload has no intrinsic size and the reserved aspect box is what keeps the two layouts in agreement */}
                <img
                  src={featuredImage}
                  alt=""
                  className="h-full w-full object-cover"
                  onError={() => setFailedFor(featuredImage)}
                />
              </div>
            )}

            <EditorialBody body={body} />

            {typeModule.showBackLink && <ContentBackLink dataPoints={{}} />}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
