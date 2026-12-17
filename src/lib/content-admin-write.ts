import { revalidatePath, revalidateTag } from 'next/cache';
import { IS_PRODUCTION_SITE } from '@/config/site';
import { recordAdminAudit } from '@/lib/admin-audit';
import type { AdminSession } from '@/lib/admin-auth';
import { type ContentType, describeSlugConflict } from '@/lib/content';
import { type ContentInput, parseContentInput } from '@/lib/content-admin-schema';
import type { LinkOverrideOptions } from '@/lib/content-links';
import {
  contentAuditSnapshot,
  isContentPublishTransition,
  resolveSavedContentPublishedAt,
  resolveStatusPublishedAt,
} from '@/lib/content-publish';
import { isCopyRegionSlug } from '@/lib/copy-regions';
import { enforceContentLinks } from '@/lib/link-check';
import { isOwnImageUrl } from '@/lib/own-media';
import {
  type ActionResult,
  type ContentRow,
  contentSlugTakenMessage,
  fail,
} from './content-admin-types';

type ContentAdminClient = AdminSession['adminClient'];

/**
 * A slug is unique on `content`, but the same path can already be claimed by a
 * legacy redirect or a real route. Only the first is a database constraint, so
 * the other two are checked here and reported by name.
 */
async function assertSlugAvailable(
  slug: string,
  client: ContentAdminClient,
  excludeId?: number,
  currentSlug?: string | null
): Promise<string | null> {
  if (excludeId !== undefined && currentSlug === slug) return null;

  const conflict = describeSlugConflict(slug);
  if (conflict) return conflict;

  const { data, error } = await client.from('content').select('id').eq('slug', slug).maybeSingle();
  if (error) return 'Could not check whether that slug is available. Try again.';
  if (data && data.id !== excludeId) {
    return contentSlugTakenMessage(slug);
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

export async function saveContentCore(
  session: AdminSession,
  rawInput: ContentInput,
  options?: LinkOverrideOptions
): Promise<ActionResult<{ id: number; updatedAt: string | null; publishedAt: string | null }>> {
  const { adminClient, adminUserId, adminEmail, mfaLevel } = session;
  /*
   * The server-side counterpart of the editor's pre-check. The measured
   * oversized-body message and the schema live in `@/lib/content-admin-schema`
   * so every caller gets the same actionable text, not just a Zod bare message.
   */
  const parsed = parseContentInput(rawInput);
  if (!parsed.ok) return fail(parsed.error);
  const data = parsed.data;

  /*
   * A copy region is addressed by slug, not by the id of the page it lives in.
   * Resolve a row already at a `copy-` slug and treat the write as an update of
   * that row; a body-only write preserves its title, excerpt, hero and metadata.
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
    if (!existingCopyRegion && data.expectedUpdatedAt !== undefined) {
      return fail('That page no longer exists');
    }
  }

  if (data.featuredImage) {
    // Absolute, non-private URLs only, and only from a host this site controls.
    if (!/^https?:$/.test(new URL(data.featuredImage).protocol)) {
      return fail('Featured image must be an http(s) URL');
    }
    if (IS_PRODUCTION_SITE && !isOwnImageUrl(data.featuredImage)) {
      return fail('Featured image must be uploaded here, or hosted on this site');
    }
  }

  /*
   * Read the stored slug before judging the submitted one: an update keeps its
   * slug, and the conflict checks belong to the new path, not the row's own.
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

  const targetId = data.id ?? existingCopyRegion?.id;
  const previousAudit = previous ? contentAuditSnapshot(previous) : null;

  const slugConflict = await assertSlugAvailable(data.slug, adminClient, targetId, previous?.slug);
  if (slugConflict) return fail(slugConflict);

  const publishedAt = resolveSavedContentPublishedAt({
    existingCopyRegion: existingCopyRegion !== null,
    existingPublishedAt: existingCopyRegion?.published_at ?? null,
    requestedPublishedAt: data.publishedAt,
    status: data.status,
    now: new Date().toISOString(),
  });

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
   * The live half of the link rule. `enforceContentLinks` is the one place the
   * four decisions live (draft unchecked, live checked, unreadable refused,
   * override literal).
   */
  const gate = await enforceContentLinks(adminClient, {
    body: data.body,
    status: data.status,
    allowBrokenLinks: options?.allowBrokenLinks,
    // A copy region's slug is an internal address, not a reader page.
    ownSlug: isCopyRegionSlug(data.slug) ? '' : data.slug,
  });
  if (!gate.ok) return fail(gate.error);

  /*
   * Publishing is an auditable event; editing a page that is already live is
   * not. The transition check keeps autosaves of published pages out of the
   * audit log while still recording the first publication and every
   * draft-to-publish transition.
   */
  const auditsPublish = isContentPublishTransition(previous?.status, data.status);
  const auditPublish = (
    outcome: 'success' | 'failure',
    targetIdForAudit: number,
    after: Record<string, unknown> | null,
    error?: string
  ) =>
    recordAdminAudit(adminClient, {
      actorUserId: adminUserId,
      actorEmail: adminEmail,
      action: 'content.publish',
      targetType: 'content',
      targetId: String(targetIdForAudit),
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
    // The precondition rides on the same UPDATE rather than a separate
    // SELECT-then-UPDATE, so a colleague's save cannot slip in between them.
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
        return fail(contentSlugTakenMessage(data.slug));
      }
      return fail(error.message);
    }
    if (!written) {
      const message =
        'Someone else saved this page while you were editing it. Reload to see their version, then reapply your changes.';
      if (auditsPublish) await auditPublish('failure', targetId, null, message);
      return fail(message);
    }

    if (auditsPublish) await auditPublish('success', written.id, publishedAfter);
    revalidateContent(data.slug, previous?.slug);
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
    if (error.code === '23505') return fail(contentSlugTakenMessage(data.slug));
    return fail(error.message);
  }
  if (auditsPublish) await auditPublish('success', created.id, publishedAfter);
  revalidateContent(data.slug);
  return {
    success: true,
    data: { id: created.id, updatedAt: created.updated_at, publishedAt: row.published_at },
  };
}

export async function setContentStatusCore(
  session: AdminSession,
  id: number,
  status: 'publish' | 'draft',
  options?: LinkOverrideOptions
): Promise<ActionResult<{ id: number; publishedAt: string | null; updatedAt: string | null }>> {
  const { adminClient, adminUserId, adminEmail, mfaLevel } = session;
  const { data: existing, error: existingError } = await adminClient
    .from('content')
    .select('slug, title, status, published_at, body')
    .eq('id', id)
    .maybeSingle();
  if (existingError) return fail(existingError.message);
  if (!existing) return fail('That page no longer exists');

  /*
   * A status write is a publish path too. The shared gate runs before the
   * status can change.
   */
  const gate = await enforceContentLinks(adminClient, {
    body: existing.body,
    status,
    allowBrokenLinks: options?.allowBrokenLinks,
    // A copy region has no public page at its own slug.
    ownSlug: isCopyRegionSlug(existing.slug) ? '' : existing.slug,
  });
  if (!gate.ok) return fail(gate.error);

  // Un-publishing a draft keeps the original publication date so restoring it
  // does not bump the page back to the top of the news feed.
  const publishedAt = resolveStatusPublishedAt(
    status,
    existing.published_at,
    new Date().toISOString()
  );

  const before = contentAuditSnapshot(existing);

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

  // `.select()` is what makes the outcome observable: an UPDATE that matches no
  // rows returns `error: null`, so without asking for the row back this reports
  // success for a write that did nothing.
  const { data: written, error } = await adminClient
    .from('content')
    .update({ status, published_at: publishedAt })
    .eq('id', id)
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

export async function deleteContentCore(
  adminClient: ContentAdminClient,
  id: number
): Promise<ActionResult> {
  const { data: existing, error: existingError } = await adminClient
    .from('content')
    .select('slug')
    .eq('id', id)
    .maybeSingle();
  if (existingError) return fail(existingError.message);
  if (!existing) return fail('That page no longer exists');

  // Ask for the deleted row back: a DELETE that matches nothing still returns
  // no error, so the returned row is the only proof the write happened.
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
export async function duplicateContentCore(
  adminClient: ContentAdminClient,
  id: number
): Promise<ActionResult<{ id: number }>> {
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
      return fail(contentSlugTakenMessage(slug));
    }
    return fail(error.message);
  }
  revalidateContent(slug);
  return { success: true, data: { id: created.id } };
}

/**
 * Roll a page back to a previous revision by writing that revision's body back
 * through the save core, so the restore itself is recorded as a new revision.
 */
export async function restoreContentRevisionCore(
  session: AdminSession,
  contentId: number,
  revisionId: number
): Promise<ActionResult<{ id: number }>> {
  const { adminClient } = session;
  const { data: revision, error } = await adminClient
    .from('content_revisions')
    .select('*')
    .eq('id', revisionId)
    .eq('content_id', contentId)
    .maybeSingle();
  if (error) return fail(error.message);
  if (!revision) return fail('That revision no longer exists');

  // The hero and publish date travel with the revision; pre-migration rows have
  // NULL and restore as before.
  const hero = revision.featured_image;
  const publishedAt = revision.published_at ?? null;

  return saveContentCore(
    session,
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
    // A restore is recovery, not authoring: recovering an older version must
    // not depend on the links inside it.
    { allowBrokenLinks: true }
  );
}
