/**
 * Reader-facing bulletin file destinations.
 *
 * The shared issue presentation (`newsletterIssuePresentation()`), the archive
 * card footer, the bulletin detail page and the broadcast email all need the
 * same answer for a PDF or archive URL: trim surrounding whitespace, treat an
 * empty or whitespace-only value as absent, and report whether either
 * destination exists. Keeping that rule here stops the card, page and email
 * from disagreeing about a padded or blank URL.
 *
 * This module owns only that reader-facing normalization and presence rule. It
 * does not own URL validation or scheme rules (`src/lib/newsletters.ts`),
 * editor/write payload trimming (`newsletter-editor-model.ts`,
 * `useNewsletterSave.ts`, `newsletters.ts`), link-gate inputs or override
 * policy (`src/lib/newsletter-links.ts`), row or editor-record defaults
 * (`src/lib/queries/civic.ts`, `/api/civic/newsletters`,
 * `newsletter-records.ts`), persistence, authorization, rendering or link
 * markup (`NewsletterCardFooter`, `/newsletters/[slug]`), email copy or
 * formatting (`buildBulletinBroadcast`), routing/navigation, or fallback copy.
 * It also does not normalize body, description, topics or dates.
 */
export interface NewsletterFileDestinationInput {
  pdfUrl?: string | null;
  archiveUrl?: string | null;
}

export interface NewsletterFileDestinations {
  /** Trimmed PDF URL, or null when absent or blank. */
  pdfUrl: string | null;
  /** Trimmed archive URL, or null when absent or blank. */
  archiveUrl: string | null;
  /** True when at least one reader-facing destination is present. */
  hasFile: boolean;
}

export function newsletterFileDestinations(
  input: NewsletterFileDestinationInput
): NewsletterFileDestinations {
  const pdfUrl = input.pdfUrl?.trim() || null;
  const archiveUrl = input.archiveUrl?.trim() || null;
  return { pdfUrl, archiveUrl, hasFile: Boolean(pdfUrl || archiveUrl) };
}
