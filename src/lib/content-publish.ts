/**
 * Pure publish-state and audit-snapshot rules for content writes.
 *
 * The content save and status actions both decide a row's publication date,
 * whether a publish transition should be audited, and what the audit snapshot
 * records. Those rules live here so the two actions cannot drift and so the
 * date rules can be checked without a database or admin session.
 */

export interface ContentAuditSnapshot {
  slug: string;
  title: string;
  status: string | null;
  published_at: string | null;
}

/** The exact "slug already used" refusal shared by create, update and duplicate. */
/** The pre/post-write row snapshot recorded on publish and unpublish audits. */
export function contentAuditSnapshot(row: ContentAuditSnapshot): ContentAuditSnapshot {
  return {
    slug: row.slug,
    title: row.title,
    status: row.status,
    published_at: row.published_at,
  };
}

/** Only the first transition into `publish` is an auditable publish event. */
export function isContentPublishTransition(
  previousStatus: string | null | undefined,
  nextStatus: string
): boolean {
  return nextStatus === 'publish' && previousStatus !== 'publish';
}

export interface SavedContentPublishedAtInput {
  /** A copy-region body write keeps the region row's own publication state. */
  existingCopyRegion: boolean;
  existingPublishedAt: string | null;
  /** Undefined means the caller did not send the field at all. */
  requestedPublishedAt: string | null | undefined;
  status: 'publish' | 'draft';
  now: string;
}

/**
 * Resolve the publication date for `saveContent`.
 *
 * - A copy-region body write keeps its existing date, stamping `now` only when
 *   it becomes published (the row would otherwise be published without a date
 *   and stay invisible to public readers).
 * - Otherwise an explicit `publishedAt` wins, including an explicit `null`;
 *   publishing without one means `now`, and a draft without one has no date.
 */
export function resolveSavedContentPublishedAt({
  existingCopyRegion,
  existingPublishedAt,
  requestedPublishedAt,
  status,
  now,
}: SavedContentPublishedAtInput): string | null {
  if (existingCopyRegion) {
    return status === 'publish' ? (existingPublishedAt ?? now) : existingPublishedAt;
  }
  if (requestedPublishedAt !== undefined) return requestedPublishedAt;
  return status === 'publish' ? now : null;
}

/**
 * Resolve the publication date for the status toggle.
 *
 * Un-publishing a draft keeps the original publication date so restoring it
 * does not bump the page back to the top of the news feed; publishing without
 * a date stamps `now`.
 */
export function resolveStatusPublishedAt(
  status: 'publish' | 'draft',
  existingPublishedAt: string | null,
  now: string
): string | null {
  return status === 'publish' ? (existingPublishedAt ?? now) : existingPublishedAt;
}
