'use server';

import { revalidatePath, revalidateTag } from 'next/cache';
import { z } from 'zod';
import { IS_PRODUCTION_SITE } from '@/config/site';
import { recordAdminAudit } from '@/lib/admin-audit';
import { requireAdmin } from '@/lib/admin-auth';
import {
  CONTENT_EXCERPT_MAX,
  CONTENT_TYPES,
  type ContentType,
  describeOversizedBody,
  describeSlugConflict,
  MAX_BODY_BYTES,
  unreachableContentSlugs,
} from '@/lib/content';
import { contentImageExtension, contentImageFileError } from '@/lib/content-image';
import { brokenLinkError, type LinkOverrideOptions } from '@/lib/content-links';
import { contentTypeModule } from '@/lib/content-types';
import { isCopyRegionSlug } from '@/lib/copy-regions';
import { isWithinGraphemeLimit } from '@/lib/editor/graphemes';
import { env } from '@/lib/env';
import { measureImageSize } from '@/lib/image-size';
import { checkContentLinksWithClient } from '@/lib/link-check';
import { isOwnImageUrl } from '@/lib/own-media';
import { getStorageUrl } from '@/lib/supabase';
import type { Database } from '@/types/supabase';

// This is a 'use server' module, so it may only export async functions.
// CONTENT_TYPES, slugifyTitle and describeSlugConflict are sync helpers; they
// live in @/lib/content and must be imported from there.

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

function fail(error: string) {
  return { success: false as const, error };
}

const slugSchema = z
  .string()
  .trim()
  .min(1, 'Slug is required')
  .max(120, 'Slug must be 120 characters or fewer')
  .regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    'Use lowercase letters, numbers and single hyphens — no spaces, underscores or accents'
  );

const contentSchema = z.object({
  id: z.number().int().positive().optional(),
  title: z.string().trim().min(1, 'Title is required').max(200),
  slug: slugSchema,
  excerpt: z
    .string()
    .trim()
    .refine(
      (value) => isWithinGraphemeLimit(value, CONTENT_EXCERPT_MAX),
      `Excerpt must be ${CONTENT_EXCERPT_MAX} characters or fewer`
    )
    .nullable()
    .optional(),
  type: z.enum(CONTENT_TYPES).default('page'),
  status: z.enum(['publish', 'draft']).default('draft'),
  /** Rendered HTML from the block editor. */
  body: z.string().max(MAX_BODY_BYTES, 'This page is too large to save').default(''),
  featuredImage: z
    .string()
    .trim()
    .url('Featured image must be a full URL')
    .max(600)
    .nullable()
    .optional(),
  publishedAt: z.string().datetime().nullable().optional(),
  /**
   * The `updated_at` this edit was based on, as a precondition on the write.
   *
   * Two organizers on one page is the normal case for a volunteer group, and
   * without this the second save silently discards the first one's work —
   * last-write-wins with no signal at all, on the one surface whose entire
   * purpose is to look after written work.
   *
   * Three states, and they mean different things:
   *   - omitted — no precondition. A caller that does not know the row's
   *     version (a restore, a test, anything older) keeps the old behaviour
   *     rather than being locked out of saving.
   *   - a string — write only if the row still carries this timestamp.
   *   - `null`  — write only if the row's timestamp *is* null. Distinct from
   *     omitted: `expectedUpdatedAt: null` is a claim about the row, and
   *     conflating the two would silently disable the guard for any page whose
   *     timestamp happens to be unset.
   *
   * `.max(64)` rather than `.datetime()`: this value is only ever compared for
   * equality, so rejecting an unfamiliar-but-valid timestamp would block a
   * legitimate save to protect nothing.
   */
  expectedUpdatedAt: z.string().max(64).nullable().optional(),
  /** Free-form SEO/structured fields the editor exposes as key/value rows. */
  metadata: z.record(z.string().max(80), z.string().max(2000)).default({}),
});

export type ContentInput = z.input<typeof contentSchema>;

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

const LIST_COLUMNS =
  'id, title, slug, excerpt, type, status, published_at, featured_image, updated_at, created_at';

export async function getContentList({
  status = 'all',
  type = 'all',
  query = '',
  page = 1,
  pageSize = 25,
  hideUnreachable = false,
}: ContentListParams = {}): Promise<ContentListResult> {
  const { adminClient } = await requireAdmin();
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

export async function getContentForEdit(
  id: number,
  /** Where the login redirect should return. Defaults to the admin section. */
  nextPath?: string
): Promise<ContentRow | null> {
  const { adminClient } = await requireAdmin(nextPath);
  const { data, error } = await adminClient.from('content').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(`Failed to load content: ${error.message}`);
  return data;
}

export async function getContentBySlugForEdit(slug: string): Promise<ContentRow | null> {
  const { adminClient } = await requireAdmin();
  const { data, error } = await adminClient
    .from('content')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  if (error) throw new Error(`Failed to load content: ${error.message}`);
  return data;
}

/**
 * A slug is unique on `content`, but the same path can already be claimed by a
 * legacy redirect or a real route. Only the first is a database constraint, so
 * the other two are checked here and reported by name.
 */
async function assertSlugAvailable(
  slug: string,
  client: Awaited<ReturnType<typeof requireAdmin>>['adminClient'],
  excludeId?: number,
  currentSlug?: string | null
): Promise<string | null> {
  /*
   * A row already owns its slug.
   *
   * The conflict checks below answer "may this page claim this path?", and a
   * row that is being updated has already claimed it. Applying them to the
   * unchanged slug made every seeded row unsaveable: `content` still holds
   * rows from the Google Sites import (`about-us`, `home`) and route-shadowed
   * rows (`faqs`, `newsletters`), and each one reports its own slug as a
   * legacy redirect or a site route. Editing the copy on such a page failed
   * with "Pick a different slug" — advice that would move the page to a URL
   * nobody links to. Keep the checks for a *changed* slug, where they are what
   * stops a page from landing somewhere unreachable.
   */
  if (excludeId !== undefined && currentSlug === slug) return null;

  const conflict = describeSlugConflict(slug);
  if (conflict) return conflict;

  const { data, error } = await client.from('content').select('id').eq('slug', slug).maybeSingle();
  if (error) return 'Could not check whether that slug is available. Try again.';
  if (data && data.id !== excludeId) {
    return `/${slug} is already used by another page.`;
  }
  return null;
}

function revalidateContent(slug?: string | null, previousSlug?: string | null): void {
  // Immediate expiry, not the `hours` cacheLife profile: a profile is
  // stale-while-revalidate, so the first load after a publish would still
  // render the previous copy. Expiring now leaves the queries' own `hours`
  // lifetime intact for time-based freshness while making the edit visible on
  // the next request.
  revalidateTag('content', { expire: 0 });
  revalidateTag('posts', { expire: 0 });
  // The sitemap carries its own tag as well as `content`: it is a separate
  // cached function, and a future sitemap input that is not content can expire
  // it without invalidating every content read.
  revalidateTag('sitemap', { expire: 0 });
  if (slug) revalidateTag(`content-${slug}`, { expire: 0 });
  // A slug change leaves the old tag orphaned, so invalidate it too.
  if (previousSlug && previousSlug !== slug)
    revalidateTag(`content-${previousSlug}`, { expire: 0 });
  revalidatePath('/admin/content');
  revalidatePath('/news');
  revalidatePath('/sitemap.xml');
  revalidatePath('/search');
}

export async function saveContent(
  rawInput: ContentInput,
  options?: LinkOverrideOptions
): Promise<ActionResult<{ id: number; updatedAt: string | null; publishedAt: string | null }>> {
  const { adminClient, adminUserId, adminEmail, mfaLevel } = await requireAdmin();
  /*
   * The server-side counterpart of the editor's pre-check.
   *
   * `contentSchema` keeps the hard boundary, but its bare message says only
   * that the page is too large. Reporting the measured count here means every
   * caller — the visual-edit route, the server action, a future surface — gets
   * the same actionable text as the client, not just the editor's toast.
   */
  const oversizedBody = describeOversizedBody(
    typeof rawInput.body === 'string' ? rawInput.body : '',
    contentTypeModule(rawInput.type).singular
  );
  if (oversizedBody) return fail(oversizedBody);
  const parsed = contentSchema.safeParse(rawInput);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message || 'Invalid input');
  const data = parsed.data;

  /*
   * A copy region is addressed by slug, not by the id of the page it lives in.
   *
   * The visual editor's inline and image writes post the region's own slug and
   * body. The first write creates the region row, so every later write has no
   * id to send — and the insert branch rejected it as a duplicate slug. The
   * operator's second edit failed with "already used by another page" despite
   * being the only editor of that region. Resolve the row already at a
   * `copy-` slug and treat the write as an update of that row.
   *
   * The body editor owns `body`; it does not own the title, excerpt, featured
   * image or metadata that the content editor may have set on the same row.
   * Those columns are preserved rather than reset by a body-only write.
   */
  let existingCopyRegion: ContentRow | null = null;
  if (data.id === undefined && isCopyRegionSlug(data.slug)) {
    const { data: existing, error } = await adminClient
      .from('content')
      .select('*')
      .eq('slug', data.slug)
      .maybeSingle();
    if (error) return fail(error.message);
    existingCopyRegion = existing;
    /*
     * An expected version means the editor read a row. If that row is gone now,
     * creating a replacement would silently discard the operator's decision to
     * edit existing copy and would start a new row without their metadata. The
     * delete is a real outcome the operator has to see and resolve.
     */
    if (!existingCopyRegion && data.expectedUpdatedAt !== undefined) {
      return fail('That page no longer exists');
    }
  }

  if (data.featuredImage) {
    // Absolute, non-private URLs only, and only from a host this site controls.
    // The page renders this into an OG image tag, so a `data:` URL or a private
    // host would either break the crawler or leak an internal hostname into a
    // public card.
    //
    // "This site" means more than the configured origin: the editor's own
    // uploader writes to the `media` bucket on the Supabase project and returns
    // a `*.supabase.co` URL, so testing against `NEXT_PUBLIC_SITE_URL` alone
    // rejected every image the CMS itself had just produced. See
    // `src/lib/own-media.ts`.
    if (!/^https?:$/.test(new URL(data.featuredImage).protocol)) {
      return fail('Featured image must be an http(s) URL');
    }
    if (IS_PRODUCTION_SITE && !isOwnImageUrl(data.featuredImage)) {
      return fail('Featured image must be uploaded here, or hosted on this site');
    }
  }

  /*
   * Read the stored slug before judging the submitted one.
   *
   * An update keeps its slug, and that must be distinguishable from a rename:
   * the conflict checks belong to the new path, not to the row's own. The row
   * is also the existence check, so a missing id is reported here rather than
   * after the write is composed.
   */
  let previous: Pick<ContentRow, 'slug' | 'title' | 'status' | 'published_at'> | null = null;
  if (data.id !== undefined) {
    const { data: existing, error: existingError } = await adminClient
      .from('content')
      .select('slug, title, status, published_at')
      .eq('id', data.id)
      .maybeSingle();
    if (existingError) return fail(existingError.message);
    if (!existing) return fail('That page no longer exists');
    previous = existing;
  } else if (existingCopyRegion) {
    previous = existingCopyRegion;
  }

  // The id the write actually targets: an explicit id, or the copy-region row
  // the slug resolved to above. Without this the update branch below would run
  // for a region and then filter on the undefined id instead of the row's own.
  const targetId = data.id ?? existingCopyRegion?.id;
  // Snapshot the pre-write values before issuing the UPDATE. The row object a
  // client returns is a value in production, but keeping the audit payload
  // independent of later mutation makes the before/after guarantee explicit.
  const previousAudit = previous
    ? {
        slug: previous.slug,
        title: previous.title,
        status: previous.status,
        published_at: previous.published_at,
      }
    : null;

  const slugConflict = await assertSlugAvailable(data.slug, adminClient, targetId, previous?.slug);
  if (slugConflict) return fail(slugConflict);

  /*
   * Publishing without an explicit date means "now"; a draft keeps whatever
   * date it had so un-drafting does not backdate it. A body-only region write
   * that publishes an existing draft gets a date here too, because otherwise
   * the row would be published but invisible to the public visibility filter.
   */
  const publishedAt = existingCopyRegion
    ? data.status === 'publish'
      ? (existingCopyRegion.published_at ?? new Date().toISOString())
      : existingCopyRegion.published_at
    : data.publishedAt !== undefined
      ? data.publishedAt
      : data.status === 'publish'
        ? new Date().toISOString()
        : null;

  const row = {
    title: existingCopyRegion ? existingCopyRegion.title : data.title,
    slug: data.slug,
    excerpt: existingCopyRegion ? existingCopyRegion.excerpt : data.excerpt || null,
    type: existingCopyRegion ? existingCopyRegion.type : data.type,
    status: data.status,
    body: data.body || null,
    featured_image: existingCopyRegion
      ? existingCopyRegion.featured_image
      : data.featuredImage || null,
    published_at: publishedAt,
    metadata: existingCopyRegion ? existingCopyRegion.metadata : data.metadata,
  };

  /*
   * The live half of the link rule.
   *
   * The editors ask before they write, but a server action, the visual-edit
   * API or a future surface can call this write directly. The browser gate is
   * a courtesy; this is the guarantee. A write whose stored status is
   * `publish` puts the body on the site now, so it is checked here. A draft is
   * not: its links may point at pages that are still being written.
   *
   * The sole bypass is the caller's literal `allowBrokenLinks: true`, which
   * the editors send only after the author chooses the banner's escape hatch.
   * A failed check refuses the write rather than guessing: an unverified body
   * must not go live through a path that could not see it.
   */
  if (data.status === 'publish') {
    // A copy region's slug is an internal address, not a page a reader can
    // open. Passing it as the document's own slug would make `/copy-…` count as
    // a live destination and hide a link that really 404s.
    const ownSlug = isCopyRegionSlug(data.slug) ? '' : data.slug;
    const linkCheck = await checkContentLinksWithClient(adminClient, data.body, ownSlug);
    if (!linkCheck.success) return fail(linkCheck.error);
    if (linkCheck.data.broken.length > 0 && options?.allowBrokenLinks !== true) {
      return fail(brokenLinkError(linkCheck.data, 'save'));
    }
  }

  /*
   * Publishing is an auditable event; editing a page that is already live is
   * not. The transition check keeps autosaves of published pages out of the
   * audit log while still recording the first publication and every
   * draft-to-publish transition.
   */
  const auditsPublish = data.status === 'publish' && previous?.status !== 'publish';
  const auditPublish = (
    outcome: 'success' | 'failure',
    targetId: number,
    after: Record<string, unknown> | null,
    error?: string
  ) =>
    recordAdminAudit(adminClient, {
      actorUserId: adminUserId,
      actorEmail: adminEmail,
      action: 'content.publish',
      targetType: 'content',
      targetId: String(targetId),
      targetLabel: row.title,
      before: previousAudit,
      after,
      mfaLevel,
      outcome,
      error: error ?? null,
    });
  const publishedAfter = {
    slug: row.slug,
    title: row.title,
    status: row.status,
    published_at: row.published_at,
  };

  if (targetId !== undefined) {
    // The precondition rides on the same UPDATE rather than on a separate
    // SELECT-then-UPDATE. Checking first would leave a window between the two
    // statements in which a colleague's save lands and is then overwritten —
    // the guard would pass and still lose their work.
    //
    // `.select(...)` is what makes the outcome observable: an UPDATE that
    // matches no rows returns `error: null` and `data: null`, which is
    // indistinguishable from success. Asking for the row back is the only way
    // to tell "wrote it" from "someone else moved it".
    let update = adminClient.from('content').update(row).eq('id', targetId);
    if (data.expectedUpdatedAt === null) {
      update = update.is('updated_at', null);
    } else if (typeof data.expectedUpdatedAt === 'string') {
      update = update.eq('updated_at', data.expectedUpdatedAt);
    }

    const { data: written, error } = await update.select('id, updated_at').maybeSingle();

    if (error) {
      if (auditsPublish) await auditPublish('failure', targetId, null, error.message);
      if (error.code === '23505') {
        return fail(`/${data.slug} is already used by another page.`);
      }
      return fail(error.message);
    }
    if (!written) {
      // Either a colleague saved in between, or the row was deleted outright.
      // Distinguishing the two costs a second round trip on a path that fires
      // once per conflict, and both are answered by the same action: reload,
      // see what is there, decide what to keep.
      const message =
        'Someone else saved this page while you were editing it. Reload to see their version, then reapply your changes.';
      if (auditsPublish) await auditPublish('failure', targetId, null, message);
      return fail(message);
    }

    if (auditsPublish) await auditPublish('success', written.id, publishedAfter);
    revalidateContent(data.slug, previous?.slug);
    // The `updated_at` the trigger just wrote, not a timestamp generated here.
    // The editor has to learn the new value or its next autosave would conflict
    // with itself — which is the failure mode that would make this feature
    // unusable within two seconds of enabling it.
    return {
      success: true,
      data: { id: written.id, updatedAt: written.updated_at, publishedAt: row.published_at },
    };
  }

  const { data: created, error } = await adminClient
    .from('content')
    .insert(row)
    .select('id, updated_at')
    .single();
  if (error) {
    if (error.code === '23505') return fail(`/${data.slug} is already used by another page.`);
    return fail(error.message);
  }
  if (auditsPublish) await auditPublish('success', created.id, publishedAfter);
  revalidateContent(data.slug);
  // `updated_at` is returned for the same reason as on update: the editor keeps
  // it as the precondition for its next write, so a freshly created page does
  // not conflict with itself on the first autosave.
  return {
    success: true,
    data: { id: created.id, updatedAt: created.updated_at, publishedAt: row.published_at },
  };
}

export async function setContentStatus(
  id: number,
  status: 'publish' | 'draft',
  options?: LinkOverrideOptions
): Promise<ActionResult<{ id: number; publishedAt: string | null; updatedAt: string | null }>> {
  const { adminClient, adminUserId, adminEmail, mfaLevel } = await requireAdmin();
  const { data: existing, error: existingError } = await adminClient
    .from('content')
    .select('slug, title, status, published_at, body')
    .eq('id', id)
    .maybeSingle();
  if (existingError) return fail(existingError.message);
  if (!existing) return fail('That page no longer exists');

  /*
   * A status write is a publish path too. The toggle can put a body live
   * without saving it, and a clean page still carries whatever a direct write
   * put in its body. Run the same rule `saveContent` runs, with the same one
   * explicit override, before the status can change.
   */
  if (status === 'publish') {
    const linkCheck = await checkContentLinksWithClient(
      adminClient,
      existing.body ?? '',
      // A copy region has no public page at its own slug.
      isCopyRegionSlug(existing.slug) ? '' : existing.slug
    );
    if (!linkCheck.success) return fail(linkCheck.error);
    if (linkCheck.data.broken.length > 0 && options?.allowBrokenLinks !== true) {
      return fail(brokenLinkError(linkCheck.data, 'save'));
    }
  }

  // Un-publishing a draft keeps the original publication date so restoring it
  // does not bump the page back to the top of the news feed.
  const publishedAt =
    status === 'publish'
      ? (existing.published_at ?? new Date().toISOString())
      : existing.published_at;

  const before = {
    slug: existing.slug,
    title: existing.title,
    status: existing.status,
    published_at: existing.published_at,
  };

  const auditAction = status === 'publish' ? 'content.publish' : 'content.unpublish';
  const auditStatus = (
    outcome: 'success' | 'failure',
    after: Record<string, unknown> | null,
    error?: string
  ) =>
    recordAdminAudit(adminClient, {
      actorUserId: adminUserId,
      actorEmail: adminEmail,
      action: auditAction,
      targetType: 'content',
      targetId: String(id),
      targetLabel: before.title,
      before,
      after,
      mfaLevel,
      outcome,
      error: error ?? null,
    });

  // `.select()` is what makes the outcome observable. An UPDATE that matches no
  // rows returns `error: null`, so without asking for the row back this reports
  // success for a write that did nothing — a "Published" toast on a page that
  // someone else deleted between the read above and this statement. The CRM's
  // own `setCRMTaskStatus` and `deleteCRMTask` both ask for the row; this did
  // not, which is what made it an oversight rather than a decision.
  const { data: written, error } = await adminClient
    .from('content')
    .update({ status, published_at: publishedAt })
    .eq('id', id)
    // The trigger moves `updated_at` on this write too. Ask for it back: the
    // editor's next save uses it as its precondition, and reporting only the
    // publication date left that next save comparing against the version from
    // before the status change — so the editor conflicted with its own write.
    .select('id, updated_at')
    .maybeSingle();
  if (error) {
    await auditStatus('failure', null, error.message);
    return fail(error.message);
  }
  if (!written) {
    await auditStatus('failure', null, 'That page no longer exists');
    return fail('That page no longer exists');
  }

  await auditStatus('success', {
    slug: existing.slug,
    title: existing.title,
    status,
    published_at: publishedAt,
  });
  revalidateContent(existing.slug);
  return {
    success: true,
    data: { id, publishedAt, updatedAt: written.updated_at ?? null },
  };
}

export async function deleteContent(id: number): Promise<ActionResult> {
  const { adminClient } = await requireAdmin();
  const { data: existing, error: existingError } = await adminClient
    .from('content')
    .select('slug')
    .eq('id', id)
    .maybeSingle();
  if (existingError) return fail(existingError.message);
  if (!existing) return fail('That page no longer exists');

  /*
   * Ask for the deleted row back. An existence check followed by a DELETE has
   * a race: if a colleague removes the row in between, PostgREST still returns
   * no error for a delete that matched nothing, and the old code reported
   * success for a write that did nothing.
   */
  const { data: deleted, error } = await adminClient
    .from('content')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error) return fail(error.message);
  if (!deleted) return fail('That page no longer exists');
  revalidateContent(existing.slug);
  return { success: true };
}

/**
 * Copy a page as a draft. The copy always lands on the draft side and gets a
 * distinct slug, so duplicating can never produce two live pages at one URL.
 */
export async function duplicateContent(id: number): Promise<ActionResult<{ id: number }>> {
  const { adminClient } = await requireAdmin();
  const { data: source, error: sourceError } = await adminClient
    .from('content')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (sourceError) return fail(sourceError.message);
  if (!source) return fail('That page no longer exists');

  const baseSlug = `${source.slug}-copy`;
  let slug = baseSlug;
  for (let attempt = 1; attempt <= 25; attempt += 1) {
    // Check the first candidate, then the numbered suffixes through -25.
    // The old `attempt = 2` loop stopped after checking -24 and refused even
    // when -25 was free.
    slug = attempt === 1 ? baseSlug : `${baseSlug}-${attempt}`;
    const conflict = await assertSlugAvailable(slug, adminClient);
    if (!conflict) break;
    if (attempt === 25) return fail('Could not find a free slug for the copy');
  }

  const { data: created, error } = await adminClient
    .from('content')
    .insert({
      title: `${source.title} (copy)`,
      slug,
      body: source.body,
      excerpt: source.excerpt,
      type: source.type,
      status: 'draft',
      published_at: null,
      featured_image: source.featured_image,
      metadata: source.metadata,
    })
    .select('id')
    .single();
  if (error) {
    if (error.code === '23505') {
      return fail(`/${slug} is already used by another page.`);
    }
    return fail(error.message);
  }
  revalidateContent(slug);
  return { success: true, data: { id: created.id } };
}

export async function getContentRevisions(
  contentId: number,
  limit = 20
): Promise<ActionResult<{ revisions: ContentRevision[] }>> {
  const { adminClient } = await requireAdmin();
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

/**
 * Roll a page back to a previous revision by writing that revision's body back
 * through `saveContent`, so the restore itself is recorded as a new revision —
 * the history is append-only and a mistaken restore is itself undoable.
 */
export async function restoreContentRevision(
  contentId: number,
  revisionId: number
): Promise<ActionResult<{ id: number }>> {
  const { adminClient } = await requireAdmin();
  const { data: revision, error } = await adminClient
    .from('content_revisions')
    .select('*')
    .eq('id', revisionId)
    .eq('content_id', contentId)
    .maybeSingle();
  if (error) return fail(error.message);
  if (!revision) return fail('That revision no longer exists');

  // The hero travels with the revision (migration `20260930000000`). Pre-migration
  // rows have `featured_image = NULL` and restore as before — no hero.
  const hero = revision.featured_image;

  // So does the publish date, and for the same reason. `saveContent` re-stamps
  // `published_at = now()` whenever a published page is written without one, so
  // restoring a March revision of a post re-dated it to today and jumped it to
  // the top of `/news` — the exact reordering `setContentStatus` was written to
  // prevent three functions away in this same file. A revision older than
  // migration `20260930120000` has `NULL` here and takes the re-dating, as it did
  // before.
  const publishedAt = revision.published_at ?? null;

  return saveContent(
    {
      id: contentId,
      title: revision.title ?? 'Untitled',
      slug: revision.slug ?? 'untitled',
      excerpt: revision.excerpt,
      type: (revision.type as ContentType) ?? 'page',
      status: (revision.status as 'publish' | 'draft') ?? 'draft',
      body: revision.body ?? '',
      featuredImage: hero ?? null,
      publishedAt,
      metadata: (revision.metadata as Record<string, string>) ?? {},
    },
    // A restore is recovery, not authoring: the documented rule is that
    // recovering an older version must not depend on the links inside it.
    { allowBrokenLinks: true }
  );
}

/**
 * How much of an uploaded file to read for its dimensions.
 *
 * 30 bytes covers a PNG's IHDR (24), a GIF's screen descriptor (10), and a
 * WebP's VP8X header (30). A JPEG has no fixed offset — its frame header sits
 * after an EXIF block that can run to tens of kilobytes — so this is a bound,
 * not a promise: a JPEG with a very large thumbnail is measured when the header
 * fits and returns `null` when it does not. That is the safe direction, since an
 * unmeasured image costs a layout shift and a wrong one also distorts.
 */
const HEADER_PROBE_BYTES = 64 * 1024;

/**
 * Upload an image for a CMS page or block and return its public URL.
 *
 * Without this the editor can only reference an image the admin already has a
 * URL for, which makes "add a photo of today's rally" a three-step detour
 * through an external host. The file lands in the same public `media` bucket
 * the rest of the site uses, so it is served by the existing CDN path and
 * needs no new bucket policy.
 *
 * The URL is absolute. That matters: `sanitizeWPContent` rewrites relative
 * `src` values to a Storage URL on every render, so storing a relative path
 * would make the stored document non-idempotent and produce a fresh revision on
 * every load.
 */
/**
 * The result carries the image's intrinsic size as well as its URL.
 *
 * The dimensions are measured from the bytes that were just written to the
 * bucket, so they cannot be wrong — unlike a size the browser reports, which does
 * not exist on the paste path or the URL field, and unlike one the author types,
 * which nobody verifies. The editor writes them onto the block, and the
 * serializer emits them as `width` / `height`, which is what lets the browser
 * reserve the space before the bytes arrive. Without them every content image on
 * the site shifted layout as it loaded.
 *
 * `null` means "this header was not readable", not "zero", and the caller treats
 * it as unknown rather than rendering a zero-sized image.
 */
export async function uploadContentImage(formData: FormData): Promise<{
  url: string;
  width: number | null;
  height: number | null;
}> {
  const file = formData.get('file');
  if (!(file instanceof File)) throw new Error('No file provided');
  // The allowlist, the limit and these words live in `@/lib/content-image`, so
  // the client that validates before the round trip and this action that
  // validates again cannot disagree.
  const invalid = contentImageFileError(file);
  if (invalid) throw new Error(invalid);

  const { adminClient } = await requireAdmin();

  // A random component, not a timestamp: two organizers uploading
  // "rally.jpg" in the same second must not collide, and a content-hash-free
  // timestamp path is exactly how that happens.
  const ext = contentImageExtension(file.type);
  const base =
    (file.name.replace(/\.[^.]+$/, '') || 'image')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'image';
  const unique = crypto.randomUUID().slice(0, 8);
  const path = `content/${base}-${unique}.${ext}`;

  const { error } = await adminClient.storage
    .from('media')
    .upload(path, file, { upsert: false, contentType: file.type });
  if (error) throw new Error(error.message);

  // Measured after a successful write, and from a copy rather than the File: the
  // File has been consumed by the upload, and re-reading it would parse a
  // megabyte again for a header we only need the first few dozen bytes of.
  const head = new Uint8Array(await file.slice(0, HEADER_PROBE_BYTES).arrayBuffer());
  const measured = measureImageSize(head, file.type);

  return {
    url: getStorageUrl(path),
    width: measured?.width ?? null,
    height: measured?.height ?? null,
  };
}

/** Remove an orphaned upload, e.g. when the author replaces an image they just added. */
export async function deleteContentImage(
  url: string
): Promise<{ deleted: boolean; retained?: 'referenced' | 'foreign' }> {
  const { adminClient } = await requireAdmin();
  const base = `${env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/media/`;
  if (!url.startsWith(base)) {
    // Only ever delete from our own bucket, and only by full path match.
    return { deleted: false, retained: 'foreign' };
  }
  const path = url.slice(base.length);
  if (!path.startsWith('content/') || path.includes('..')) {
    return { deleted: false, retained: 'foreign' };
  }

  /**
   * Check every reference before removing, including revisions.
   *
   * This action was previously an unconditional `storage.remove()`, which made
   * a careless click a data-loss event: the same upload is routinely used twice
   * — two blocks on one page, a hero image reused across pages, a revision that
   * would then restore an image that no longer exists. The author's own unsaved
   * edits are not visible here either, so the check can only be conservative.
   *
   * The failure direction is deliberate. Declining to delete leaves an orphaned
   * file, which is garbage; deleting a file still in use is broken content on a
   * live page. Revisions are checked as well as live rows, because a restore
   * that points at a deleted object is worse than a restore that 404s.
   */
  const [bodyRefs, imageRefs, revisionRefs] = await Promise.all([
    adminClient.from('content').select('id').like('body', `%${path}%`).limit(1),
    adminClient.from('content').select('id').eq('featured_image', url).limit(1),
    adminClient.from('content_revisions').select('id').like('body', `%${path}%`).limit(1),
  ]);
  const referenceError = bodyRefs.error ?? imageRefs.error ?? revisionRefs.error;
  if (referenceError) return { deleted: false };

  const referenced =
    (bodyRefs.data?.length ?? 0) > 0 ||
    (imageRefs.data?.length ?? 0) > 0 ||
    (revisionRefs.data?.length ?? 0) > 0;
  if (referenced) return { deleted: false, retained: 'referenced' };

  const { error } = await adminClient.storage.from('media').remove([path]);
  if (error) return { deleted: false };
  return { deleted: true };
}
