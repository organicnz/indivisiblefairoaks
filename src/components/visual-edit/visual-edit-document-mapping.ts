import type { ContentInput } from '@/lib/actions/content';
import type { VisualContentRow } from '@/types/unified';

/**
 * Pure document-identity and page-write payload mapping for the visual editor.
 *
 * Owns:
 * - the root-only lookup slug (`/` and empty -> `home`, otherwise null) used
 *   before a rowless fallback runs;
 * - the permissive pathname -> fallback slug rule used when a document has no
 *   saved row or route slug;
 * - the slug -> human-readable fallback title rule;
 * - the shared `ContentInput` row defaults for visual-editor page writes.
 *
 * Does not own:
 * - saved-row precedence or which title/slug wins; callers keep their own
 *   order (row, region, page field, DOM heading, target label);
 * - CMS slug eligibility (`cmsSlugForPath`), reserved-slug conflicts
 *   (`describeSlugConflict`), copy-region slugs or route resolution;
 * - Connect's `documentSlug ?? 'home'` slug fallback, which is intentionally
 *   local because it differs from the pathname rule;
 * - the export snapshot's `page` fallback or the settings dialog's display
 *   path, which are different rules;
 * - authorization, persistence, saved-row adoption, rendering, navigation,
 *   toasts or whether a document is savable.
 */
export function visualEditRootSlug(pathname: string): string | null {
  return pathname === '/' || pathname === '' ? 'home' : null;
}

export function visualEditFallbackSlug(pathname: string): string {
  return (
    visualEditRootSlug(pathname) ??
    pathname
      .replace(/^\//, '')
      .replace(/[^a-z0-9-]/gi, '-')
      .toLowerCase()
  );
}

export function visualEditFallbackTitle(slug: string): string {
  return slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export interface VisualEditContentPayloadInput {
  row: VisualContentRow | null;
  title: string;
  slug: string;
  status: 'publish' | 'draft';
  body: string;
  featuredImage: string | null;
}

export function visualEditContentPayload({
  row,
  title,
  slug,
  status,
  body,
  featuredImage,
}: VisualEditContentPayloadInput): ContentInput {
  return {
    id: row?.id,
    title,
    slug,
    excerpt: row?.excerpt || null,
    type: (row?.type as 'page' | 'post') || 'page',
    status,
    body,
    featuredImage,
    publishedAt: row?.published_at ?? undefined,
    expectedUpdatedAt: row?.updated_at ?? undefined,
    metadata: row?.metadata ?? {},
  };
}
