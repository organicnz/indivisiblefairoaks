import type { AdminSession } from '@/lib/admin-auth';
import {
  contentImageExtension,
  contentImageFileError,
  IMAGE_HEADER_PROBE_BYTES,
} from '@/lib/content-image';
import { env } from '@/lib/env';
import { measureImageSize } from '@/lib/image-size';
import { getStorageUrl } from '@/lib/supabase';

type ContentAdminClient = AdminSession['adminClient'];

export interface UploadedContentImage {
  url: string;
  width: number | null;
  height: number | null;
}

export type DeleteContentImageResult = {
  deleted: boolean;
  retained?: 'referenced' | 'foreign';
};

/**
 * Validate the uploaded file and return it. Runs before `requireAdmin()` so an
 * invalid upload is refused without reading the admin session, exactly like the
 * original action did.
 */
export function contentImageUploadFile(formData: FormData): File {
  const file = formData.get('file');
  if (!(file instanceof File)) throw new Error('No file provided');
  // The allowlist, the limit and these words live in `@/lib/content-image`, so
  // the client that validates before the round trip and this action that
  // validates again cannot disagree.
  const invalid = contentImageFileError(file);
  if (invalid) throw new Error(invalid);
  return file;
}

/**
 * Upload an image for a CMS page or block into the public `media` bucket and
 * return its absolute URL plus server-measured dimensions.
 */
export async function uploadContentImageCore(
  adminClient: ContentAdminClient,
  file: File
): Promise<UploadedContentImage> {
  // A random component, not a timestamp: two organizers uploading
  // "rally.jpg" in the same second must not collide.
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

  // Measured after a successful write, from a copy rather than the File: the
  // File has been consumed by the upload.
  const head = new Uint8Array(await file.slice(0, IMAGE_HEADER_PROBE_BYTES).arrayBuffer());
  const measured = measureImageSize(head, file.type);

  return {
    url: getStorageUrl(path),
    width: measured?.width ?? null,
    height: measured?.height ?? null,
  };
}

/**
 * Remove an orphaned upload, e.g. when the author replaces an image they just
 * added. Only our own `content/` namespace is eligible, and every live row and
 * revision is checked before deleting.
 */
export async function deleteContentImageCore(
  adminClient: ContentAdminClient,
  url: string
): Promise<DeleteContentImageResult> {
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
   * Check every reference before removing, including revisions. Declining to
   * delete leaves an orphaned file; deleting a file still in use is broken
   * content on a live page, and a restore that points at a deleted object is
   * worse than a restore that 404s.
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
