import type { VisualContentRow } from '@/types/unified';
import type { VisualEditPersistedWrite } from './useVisualEditPersist';
import { visualEditRowAfterWrite, visualEditRowFromSaved } from './visual-edit-row-adoption';

/**
 * Adopt the server's acknowledged write as the editor's saved document.
 *
 * The saved body is what the server accepted, not what was asked for. If the
 * row is new, the id and timestamps come from the server; inventing an id
 * would make the next save address a row the operator never read. A missing
 * server id therefore leaves the row untouched.
 */
export function adoptPersistedWrite(
  previous: VisualContentRow | null,
  saved: VisualEditPersistedWrite,
  now: string = new Date().toISOString()
): VisualContentRow | null {
  const { data, body, title, slug, featuredImage, status } = saved;
  if (previous) {
    return visualEditRowAfterWrite(
      previous,
      {
        status,
        body,
        updatedAt: data?.updatedAt,
        publishedAt: data?.publishedAt,
      },
      { now, publishFallback: true }
    );
  }
  if (!data) return previous;
  return visualEditRowFromSaved({
    data,
    title,
    slug,
    status,
    body,
    featuredImage,
    now,
  });
}
