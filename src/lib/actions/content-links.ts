'use server';

import { requireAdmin } from '@/lib/admin-auth';
import type { LinkAttachment } from '@/lib/content-links';
import { checkContentLinksWithClient, type LinkCheckResult } from '@/lib/link-check';

/**
 * Which internal destinations in this write point at a page or upload that does
 * not exist.
 *
 * The check itself lives in `src/lib/link-check.ts` so the bulletin actions and
 * the API route can run it without a browser or a second admin session. This
 * action is the editor's entry point: it supplies the signed-in admin's client
 * and passes the same report back to the banner.
 *
 * `ownSlug` is the document being written. It is added to the known set because
 * this check runs *before* the write: a page that links to itself is not broken,
 * and the row it will live at is not published yet. Any other draft slug stays
 * missing, which is correct — nothing links to a page that has no URL.
 *
 * `attachments` are the bulletin's PDF and archive fields. They are printed into
 * the broadcast but are not anchors in the body, so the editor passes them here
 * and the server paths pass the same values.
 */
export async function checkContentLinks(
  body: string,
  ownSlug = '',
  attachments: readonly LinkAttachment[] = []
): Promise<LinkCheckResult> {
  const { adminClient } = await requireAdmin();
  return checkContentLinksWithClient(adminClient, body, ownSlug, attachments);
}
