import type { AdminSession } from '@/lib/admin-auth';
import { unreachableContentSlugs } from '@/lib/content';
import {
  type ActionResult,
  type ContentListParams,
  type ContentListResult,
  type ContentRevision,
  type ContentRow,
  fail,
} from './content-admin-types';

type ContentAdminClient = AdminSession['adminClient'];

const LIST_COLUMNS =
  'id, title, slug, excerpt, type, status, published_at, featured_image, updated_at, created_at';

/** The content directory query behind `getContentList`. */
export async function listContentRows(
  adminClient: ContentAdminClient,
  {
    status = 'all',
    type = 'all',
    query = '',
    page = 1,
    pageSize = 25,
    hideUnreachable = false,
  }: ContentListParams = {}
): Promise<ContentListResult> {
  const safePage = Math.max(1, page);
  const safePageSize = Math.min(100, Math.max(1, pageSize));

  let queryBuilder = adminClient.from('content').select(LIST_COLUMNS, { count: 'exact' });
  if (status !== 'all') queryBuilder = queryBuilder.eq('status', status);
  if (type !== 'all') queryBuilder = queryBuilder.eq('type', type);

  // `or` is PostgREST filter syntax, so strip its structural characters from the
  // user's text exactly as the CRM search and content queries already do.
  const trimmed = query.trim();
  const safe = trimmed.replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim();

  let hiddenCount = 0;
  if (hideUnreachable) {
    // Server-side, not a client-side slice: a pager whose count includes rows it
    // never renders is worse than no filter. Slugs come from static config, and
    // the schema forbids quotes/commas in a slug, so the quoted list cannot
    // inject PostgREST syntax.
    const hidden = unreachableContentSlugs();
    if (hidden.length > 0) {
      const list = hidden.map((slug) => `"${slug}"`).join(',');
      queryBuilder = queryBuilder.not('slug', 'in', `(${list})`);

      // The second query answers the only question the filtered total cannot:
      // how much is the filter hiding? It has to carry the same search/status/
      // type filters, or the number would describe a different list.
      let hiddenBuilder = adminClient.from('content').select('id', { count: 'exact', head: true });
      if (status !== 'all') hiddenBuilder = hiddenBuilder.eq('status', status);
      if (type !== 'all') hiddenBuilder = hiddenBuilder.eq('type', type);
      if (safe) {
        hiddenBuilder = hiddenBuilder.or(`title.ilike.%${safe}%,slug.ilike.%${safe}%`);
      }
      const { count: hiddenRows, error: hiddenError } = await hiddenBuilder.in('slug', hidden);
      if (hiddenError) throw new Error(`Failed to count hidden content: ${hiddenError.message}`);
      if (hiddenRows === null) {
        throw new Error('Failed to count hidden content: total count unavailable');
      }
      hiddenCount = hiddenRows;
    }
  }

  if (safe) {
    queryBuilder = queryBuilder.or(`title.ilike.%${safe}%,slug.ilike.%${safe}%`);
  }

  const { data, error, count } = await queryBuilder
    .order('updated_at', { ascending: false })
    .range((safePage - 1) * safePageSize, safePage * safePageSize - 1);

  if (error) throw new Error(`Failed to load content: ${error.message}`);
  if (count === null) {
    throw new Error('Failed to load content: total count unavailable');
  }
  return {
    rows: data ?? [],
    totalCount: count,
    page: safePage,
    pageSize: safePageSize,
    hiddenCount,
  };
}

export async function findContentForEdit(
  adminClient: ContentAdminClient,
  id: number
): Promise<ContentRow | null> {
  const { data, error } = await adminClient.from('content').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(`Failed to load content: ${error.message}`);
  return data;
}

export async function findContentBySlugForEdit(
  adminClient: ContentAdminClient,
  slug: string
): Promise<ContentRow | null> {
  const { data, error } = await adminClient
    .from('content')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw new Error(`Failed to load content: ${error.message}`);
  return data;
}

export async function listContentRevisions(
  adminClient: ContentAdminClient,
  contentId: number,
  limit = 20
): Promise<ActionResult<{ revisions: ContentRevision[] }>> {
  const { data, error } = await adminClient
    .from('content_revisions')
    .select('*')
    .eq('content_id', contentId)
    .order('created_at', { ascending: false })
    .order('id', { ascending: false })
    .limit(Math.min(50, Math.max(1, limit)));
  if (error) return fail(error.message);
  return { success: true, data: { revisions: data ?? [] } };
}
