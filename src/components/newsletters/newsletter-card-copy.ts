/**
 * The words the public archive card and the editor preview both render.
 *
 * They used to keep separate copies: the preview said "Chapter bulletin" and
 * "Read summary", while the public card said "Chapter Bulletin" and
 * "Read Summary". One source keeps casing and wording identical on both
 * surfaces, and the footer component below owns the states that choose them.
 */
export const NEWSLETTER_CARD_COPY = {
  tag: 'Chapter Bulletin',
  readFullIssue: 'Read Full Issue',
  readSummary: 'Read Summary',
  onsiteIssue: 'On-site issue',
  pdf: 'PDF',
  archive: 'Archive',
} as const;
