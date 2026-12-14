/**
 * The bulletin copy shared by the archive card, the editor preview and the
 * detail masthead eyebrow.
 *
 * The card CTA labels stay direct constants because `check-data-points.mjs`
 * compares the editable `news.read_bulletin` fallback with its seed. The state
 * that chooses between them comes from `newsletterIssuePresentation`; the
 * wording is not a second copy of that rule.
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
