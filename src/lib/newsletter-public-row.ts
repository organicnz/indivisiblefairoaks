/**
 * Public bulletin row defaults.
 *
 * The public archive query layer (`getNewsletters()` and
 * `getNewsletterBySlug()` in `src/lib/queries/civic.ts`) and the public JSON
 * endpoint (`GET /api/civic/newsletters`) both read `newsletters` rows whose
 * reader-facing columns may be absent while a deployment predates a migration.
 * They need one fallback shape: a missing body is an empty string, an absent
 * or blank PDF/archive URL is null, and a missing topic list is an empty array.
 * Keeping that rule here stops the archive and the API from filling different
 * defaults for the same row.
 *
 * This module owns only those four field defaults and the shallow copy that
 * preserves every other column. It deliberately does not trim a present body
 * or URL, validate a URL or scheme, or sanitize HTML: reader-facing URL
 * trimming and presence live in `newsletterFileDestinations()`
 * (`src/lib/newsletter-reader-files.ts`), write validation and URL scheme
 * rules live in `src/lib/newsletters.ts`, and the public API route sanitizes
 * the normalized body through `sanitizeWPContent()` for its own response.
 *
 * It also does not own topic normalization (`normalizeNewsletterTopics()` in
 * `src/lib/news-text/topics.ts`), editor-record conversion and its extra
 * `sort_order` / `published_at` defaults (`newsletter-records.ts`), the
 * visibility filter or caching/ordering policy (`buildNewsletterVisibilityFilter()`
 * in `src/lib/queries/civic.ts`), persistence, authorization, HTTP status
 * codes or response envelopes (`/api/civic/newsletters`), rendering,
 * navigation or fallback copy.
 */
export interface NewsletterPublicRowInput {
  body?: unknown;
  pdf_url?: unknown;
  archive_url?: unknown;
  topics?: unknown;
}

export interface NewsletterPublicRowFields {
  body: string;
  pdf_url: string | null;
  archive_url: string | null;
  topics: string[];
}

export function normalizeNewsletterPublicRow<T extends NewsletterPublicRowInput>(
  row: T
): Omit<T, keyof NewsletterPublicRowFields> & NewsletterPublicRowFields {
  return {
    ...row,
    body: typeof row.body === 'string' ? row.body : '',
    pdf_url: typeof row.pdf_url === 'string' && row.pdf_url.trim() ? row.pdf_url : null,
    archive_url:
      typeof row.archive_url === 'string' && row.archive_url.trim() ? row.archive_url : null,
    topics: Array.isArray(row.topics) ? (row.topics as string[]) : [],
  };
}
