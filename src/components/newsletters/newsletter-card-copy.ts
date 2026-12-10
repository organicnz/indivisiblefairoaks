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
  /** Editor-only placeholders for an empty draft; the public card hides them. */
  dateFallback: 'Issue date',
  titleFallback: 'Bulletin title',
  descriptionFallback: 'A short summary of this bulletin will appear here.',
} as const;
