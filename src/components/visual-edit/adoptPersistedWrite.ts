import type { VisualContentRow } from '@/types/unified';
import type { VisualEditPersistedWrite } from './useVisualEditPersist';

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
    return {
      ...previous,
      status,
      body,
      updated_at: data?.updatedAt ?? previous.updated_at,
      published_at:
        data?.publishedAt ?? previous.published_at ?? (status === 'publish' ? now : null),
    };
  }
  if (!data) return previous;
  return {
    id: data.id,
    title,
    slug,
    excerpt: null,
    type: 'page',
    status,
    body,
    featured_image: featuredImage,
    metadata: {},
    updated_at: data.updatedAt,
    created_at: now,
    published_at: data.publishedAt ?? (status === 'publish' ? now : null),
  };
}
