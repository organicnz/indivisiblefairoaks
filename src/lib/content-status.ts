/**
 * The one display wording for a content row's publish state.
 *
 * The content table, dashboard, composer header and visual editor all printed
 * their own `status === 'publish' ? 'Published' : 'Draft'` branch. Keeping the
 * words here means a new surface cannot drift to "Published" on one screen and
 * "Live" on another while the underlying status is the same.
 */
export const CONTENT_STATUS_COPY = {
  publish: 'Published',
  draft: 'Draft',
} as const;

export type ContentStatusLabel = (typeof CONTENT_STATUS_COPY)[keyof typeof CONTENT_STATUS_COPY];

export function contentStatusLabel(status: string | null | undefined): ContentStatusLabel {
  return status === 'publish' ? CONTENT_STATUS_COPY.publish : CONTENT_STATUS_COPY.draft;
}
