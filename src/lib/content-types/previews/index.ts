import { ActionPreview } from './action';
import { EventPreview } from './event';
import { NewsletterPreview } from './newsletter';
import { PagePreview } from './page';
import { PostPreview } from './post';
import type { PreviewKey, PreviewRendererEntry } from './types';

/**
 * The one preview registry.
 *
 * A preview key selects both the renderer and the chrome. Content rows open the
 * full-page dialog; the bulletin uses the inline archive card. Adding a new
 * content type is one renderer and one entry — the shared shell does not learn
 * its markup.
 */
const PREVIEW_RENDERERS = {
  page: { chrome: 'dialog', renderer: PagePreview },
  post: { chrome: 'dialog', renderer: PostPreview },
  action: { chrome: 'dialog', renderer: ActionPreview },
  event: { chrome: 'dialog', renderer: EventPreview },
  newsletter: { chrome: 'inline', renderer: NewsletterPreview },
} as const satisfies Record<PreviewKey, PreviewRendererEntry>;

/** Resolve a draft's renderer and chrome. Unknown keys fall back to a page. */
export function previewRendererFor(key: PreviewKey): PreviewRendererEntry {
  return PREVIEW_RENDERERS[key] ?? PREVIEW_RENDERERS.page;
}
