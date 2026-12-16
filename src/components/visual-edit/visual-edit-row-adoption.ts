import type { VisualContentRow } from '@/types/unified';

type Now = string | (() => string);

const resolveNow = (now: Now) => (typeof now === 'function' ? now() : now);

/**
 * Pure saved-row construction and post-write updates for the visual editor.
 *
 * Owns:
 * - the `VisualContentRow` shape created after a first save;
 * - field patching on an existing row;
 * - the version (`updated_at`) and publication (`published_at`) timestamp
 *   fallback rules, including whether a null `updated_at` falls back.
 *
 * Does not own:
 * - server writes, authorization, saved-body baselines or React state setters;
 * - which fields a caller changes or which toast copy follows;
 * - rendering, navigation or whether a document is savable.
 */
export interface VisualEditSavedRowData {
  id: number;
  updatedAt: string | null;
  publishedAt?: string | null;
}

export interface VisualEditNewRowInput {
  data: VisualEditSavedRowData;
  title: string;
  slug: string;
  status: 'publish' | 'draft';
  body: string;
  featuredImage: string | null;
  now?: Now;
}

export function visualEditRowFromSaved({
  data,
  title,
  slug,
  status,
  body,
  featuredImage,
  now = new Date().toISOString(),
}: VisualEditNewRowInput): VisualContentRow {
  const createdAt = resolveNow(now);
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
    created_at: createdAt,
    published_at: data.publishedAt ?? (status === 'publish' ? resolveNow(now) : null),
  };
}

export interface VisualEditRowPatch {
  title?: string;
  slug?: string;
  status?: 'publish' | 'draft';
  body?: string;
  featuredImage?: string | null;
  updatedAt?: string | null;
  publishedAt?: string | null;
}

export interface VisualEditRowUpdateOptions {
  now?: Now;
  /** When true, a publish with no saved or previous date gets `now`. */
  publishFallback?: boolean;
  /** When false, a null `updatedAt` is written as null instead of kept. */
  updatedAtFallback?: boolean;
}

export function visualEditRowAfterWrite(
  previous: VisualContentRow,
  patch: VisualEditRowPatch,
  {
    now = new Date().toISOString(),
    publishFallback = false,
    updatedAtFallback = true,
  }: VisualEditRowUpdateOptions = {}
): VisualContentRow {
  const status = patch.status ?? previous.status;
  const updatedAt =
    patch.updatedAt === undefined || (patch.updatedAt === null && updatedAtFallback)
      ? previous.updated_at
      : patch.updatedAt;
  const publishedAt =
    patch.publishedAt ??
    previous.published_at ??
    (publishFallback && status === 'publish' ? resolveNow(now) : null);

  return {
    ...previous,
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.slug !== undefined ? { slug: patch.slug } : {}),
    ...(patch.status !== undefined ? { status: patch.status } : {}),
    ...(patch.body !== undefined ? { body: patch.body } : {}),
    ...(patch.featuredImage !== undefined ? { featured_image: patch.featuredImage } : {}),
    updated_at: updatedAt,
    published_at: publishedAt,
  };
}
