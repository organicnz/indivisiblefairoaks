'use server';

import { requireAdmin } from '@/lib/admin-auth';
import {
  contentImageUploadFile,
  type DeleteContentImageResult,
  deleteContentImageCore,
  type UploadedContentImage,
  uploadContentImageCore,
} from '@/lib/content-admin-media';
import {
  findContentBySlugForEdit,
  findContentForEdit,
  listContentRevisions,
  listContentRows,
} from '@/lib/content-admin-read';
import type { ContentInput } from '@/lib/content-admin-schema';
import type {
  ActionResult,
  ContentListParams,
  ContentListResult,
  ContentListRow,
  ContentRevision,
  ContentRow,
} from '@/lib/content-admin-types';
import {
  deleteContentCore,
  duplicateContentCore,
  restoreContentRevisionCore,
  saveContentCore,
  setContentStatusCore,
} from '@/lib/content-admin-write';
import type { LinkOverrideOptions } from '@/lib/content-links';

// This is a 'use server' module, so it may only export async functions (and
// erased types). The schemas, types, read/write cores and image handling live
// in `@/lib/content-admin-*`; CONTENT_TYPES, slugifyTitle and
// describeSlugConflict live in @/lib/content.

export type {
  ActionResult,
  ContentInput,
  ContentListParams,
  ContentListResult,
  ContentListRow,
  ContentRevision,
  ContentRow,
};

export async function getContentList(params: ContentListParams = {}): Promise<ContentListResult> {
  const { adminClient } = await requireAdmin();
  return listContentRows(adminClient, params);
}

export async function getContentForEdit(
  id: number,
  /** Where the login redirect should return. Defaults to the admin section. */
  nextPath?: string
): Promise<ContentRow | null> {
  const { adminClient } = await requireAdmin(nextPath);
  return findContentForEdit(adminClient, id);
}

export async function getContentBySlugForEdit(slug: string): Promise<ContentRow | null> {
  const { adminClient } = await requireAdmin();
  return findContentBySlugForEdit(adminClient, slug);
}

export async function saveContent(
  rawInput: ContentInput,
  options?: LinkOverrideOptions
): Promise<ActionResult<{ id: number; updatedAt: string | null; publishedAt: string | null }>> {
  const session = await requireAdmin();
  return saveContentCore(session, rawInput, options);
}

export async function setContentStatus(
  id: number,
  status: 'publish' | 'draft',
  options?: LinkOverrideOptions
): Promise<ActionResult<{ id: number; publishedAt: string | null; updatedAt: string | null }>> {
  const session = await requireAdmin();
  return setContentStatusCore(session, id, status, options);
}

export async function deleteContent(id: number): Promise<ActionResult> {
  const { adminClient } = await requireAdmin();
  return deleteContentCore(adminClient, id);
}

/** Copy a page as a draft with a distinct slug. */
export async function duplicateContent(id: number): Promise<ActionResult<{ id: number }>> {
  const { adminClient } = await requireAdmin();
  return duplicateContentCore(adminClient, id);
}

export async function getContentRevisions(
  contentId: number,
  limit = 20
): Promise<ActionResult<{ revisions: ContentRevision[] }>> {
  const { adminClient } = await requireAdmin();
  return listContentRevisions(adminClient, contentId, limit);
}

/** Restore a revision through the save core so the restore is itself audited as a new revision. */
export async function restoreContentRevision(
  contentId: number,
  revisionId: number
): Promise<ActionResult<{ id: number }>> {
  const session = await requireAdmin();
  return restoreContentRevisionCore(session, contentId, revisionId);
}

/** Upload an image for a CMS page or block and return its public URL and dimensions. */
export async function uploadContentImage(formData: FormData): Promise<UploadedContentImage> {
  const file = contentImageUploadFile(formData);
  const { adminClient } = await requireAdmin();
  return uploadContentImageCore(adminClient, file);
}

/** Remove an orphaned upload, e.g. when the author replaces an image they just added. */
export async function deleteContentImage(url: string): Promise<DeleteContentImageResult> {
  const { adminClient } = await requireAdmin();
  return deleteContentImageCore(adminClient, url);
}
