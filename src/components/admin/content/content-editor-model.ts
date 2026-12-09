import type { SaveFailure } from '@/components/admin/editorial/useDocumentSession';
import type { ContentRow } from '@/lib/actions/content';
import type { ContentType } from '@/lib/content';
import type { EditorFields } from './editor-fields';

export interface ContentEditorInitial {
  id?: number;
  title: string;
  slug: string;
  excerpt: string | null;
  type: string;
  status: string;
  body: string | null;
  featuredImage: string | null;
  publishedAt: string | null;
  /**
   * Row creation time, which is what the public page prints as "Published".
   * Distinct from `publishedAt`, and null-checked rather than defaulted because
   * a preview showing the wrong date is worse than one showing none.
   */
  createdAt?: string | null;
  /**
   * The row's `updated_at` as loaded, used as a precondition on every write.
   *
   * Two organizers editing one page is routine for a volunteer group, and
   * last-write-wins discards a colleague's afternoon with no signal. Sending
   * this back on save turns that into a refusal the author can act on.
   */
  updatedAt?: string | null;
  metadata?: Record<string, string> | null;
}

/** The one label for a failed write, shared by the header and the banner. */
export function saveFailureLabel(failure: SaveFailure | null): string | null {
  if (!failure) return null;
  return failure.via === 'manual' ? 'Save failed' : 'Autosave failed';
}

/** The editable fields as they arrive from the server row. */
export function fieldsFromInitial(initial: ContentEditorInitial): EditorFields {
  return {
    title: initial.title,
    slug: initial.slug,
    excerpt: initial.excerpt ?? '',
    type: (initial.type as ContentType) ?? 'page',
    status: initial.status === 'publish' ? 'publish' : 'draft',
    featuredImage: initial.featuredImage ?? '',
    body: initial.body ?? '',
    metaTitle: initial.metadata?.meta_title ?? '',
    metaDescription: initial.metadata?.meta_description ?? '',
  };
}

/**
 * The same shape after a revision restore re-reads the row.
 *
 * The body is deliberately *not* canonicalized here. The caller replaces the
 * block document first, and the saved baseline must describe the exact row the
 * server now has — not a second serialization that could disagree with it.
 */
export function fieldsFromRow(row: ContentRow): EditorFields {
  const metadata = row.metadata as Record<string, string> | null;
  return {
    title: row.title,
    slug: row.slug,
    excerpt: row.excerpt ?? '',
    type: (row.type as ContentType) ?? 'page',
    status: row.status === 'publish' ? 'publish' : 'draft',
    featuredImage: row.featured_image ?? '',
    body: row.body ?? '',
    metaTitle: metadata?.meta_title ?? '',
    metaDescription: metadata?.meta_description ?? '',
  };
}
