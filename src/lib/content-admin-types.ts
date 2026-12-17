import type { ContentType } from '@/lib/content';
import type { Database } from '@/types/supabase';

/**
 * Shared content-admin types and the small failure envelope used by the
 * action modules and their non-action cores.
 */

export type ContentRow = Database['public']['Tables']['content']['Row'];
export type ContentRevision = Database['public']['Tables']['content_revisions']['Row'];

/** The subset of columns the directory list renders — never the body. */
export type ContentListRow = Pick<
  ContentRow,
  | 'id'
  | 'title'
  | 'slug'
  | 'excerpt'
  | 'type'
  | 'status'
  | 'published_at'
  | 'featured_image'
  | 'updated_at'
  | 'created_at'
>;

export type ActionResult<T = undefined> =
  | ({ success: true } & (T extends undefined ? { data?: undefined } : { data: T }))
  | { success: false; error: string };

export function fail(error: string) {
  return { success: false as const, error };
}

/** The one message for a slug that another page already owns. */
export function contentSlugTakenMessage(slug: string): string {
  return `/${slug} is already used by another page.`;
}

export interface ContentListParams {
  status?: 'all' | 'publish' | 'draft';
  type?: 'all' | ContentType;
  query?: string;
  page?: number;
  pageSize?: number;
  /** Exclude slugs a coded route or legacy redirect already owns. */
  hideUnreachable?: boolean;
}

export interface ContentListResult {
  rows: ContentListRow[];
  totalCount: number;
  page: number;
  pageSize: number;
  /** Rows matching the same filters that the unreachable exclusion hides. */
  hiddenCount: number;
}
