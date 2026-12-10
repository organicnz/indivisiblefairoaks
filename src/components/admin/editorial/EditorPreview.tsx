'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { contentTypeModule } from '@/lib/content-types';
import { previewRendererFor } from '@/lib/content-types/previews';
import type {
  ContentPreviewInput,
  NewsletterPreviewInput,
} from '@/lib/content-types/previews/types';

type EditorPreviewProps =
  | {
      /** The live content draft, exactly as the editor currently holds it. */
      input: ContentPreviewInput;
      /** Dialog previews must be closable; the shell cannot close itself. */
      onClose: () => void;
    }
  | {
      /** The live bulletin draft. This preview renders inline, with no dialog. */
      input: NewsletterPreviewInput;
      onClose?: never;
    };

/**
 * The one preview entry point for every authoring surface.
 *
 * The input is the live draft. The registry selects the per-type renderer and
 * the chrome: a page, post, action or event opens the full-page Radix dialog,
 * while a bulletin renders the archive card inline in its editor. This is the
 * only component that owns the dialog chrome, focus trap and close action.
 *
 * The point of a preview is that it is honest, so the dialog renders through
 * the same sanitizer and prose classes as `src/app/[slug]/page.tsx`. A preview
 * that styled itself differently would be a lie the author ships on.
 *
 * Radix is used rather than a hand-rolled `role="dialog"`. That version
 * declared `aria-modal="true"` and moved focus to the close button, but trapped
 * nothing: Tab walked out of the preview and into the editor behind it, so a
 * keyboard user landed in the body of a document they believed they had left.
 * Radix gives the trap, the focus restore on close, and Escape.
 */
export function EditorPreview({ input, onClose }: EditorPreviewProps) {
  const { chrome, renderer: Renderer } = previewRendererFor(input.previewKey);

  if (chrome === 'inline') return <Renderer input={input} />;

  // The type module owns the noun. The preview must not keep a second copy of
  // "page", "post", "action item" or "event", or the two will drift.
  const dialogTitle = input.title || `Untitled ${contentTypeModule(input.previewKey).singular}`;

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose?.()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[120] bg-secondary/80 backdrop-blur-sm data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <Dialog.Content
          // The stacking scale in AGENTS.md: content sits 10 above its overlay,
          // and a modal layer clears every non-modal one. 130 is the top of the
          // scale, shared with the command palette, which cannot be open at the
          // same time as this.
          className="admin-surface fixed inset-0 z-[130] overflow-y-auto bg-surface-card focus:outline-none"
        >
          <Dialog.Title className="sr-only">Preview of {dialogTitle}</Dialog.Title>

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

          <Renderer input={input} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
