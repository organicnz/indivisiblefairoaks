import { editorialBodyPlainText } from '@/lib/editorial-body';
import {
  type NewsletterFileDestinationInput,
  newsletterFileDestinations,
} from '@/lib/newsletter-reader-files';

/**
 * The one bulletin issue presentation.
 *
 * This is the reader-facing layer, deliberately separate from
 * `src/lib/newsletters.ts`, which owns the write contract. The masthead status
 * row, the issue body panel, the archive card and the `/news` latest-bulletin
 * callout all ask the same questions: does this record carry a readable body,
 * does it carry a file, and does that add up to a full issue? They used to
 * answer separately, which is how the page's status and the preview's body
 * label could disagree. This derivation owns the readable-body rule, the
 * full-issue rule and the labels that follow from them. File presence is
 * delegated to `newsletterFileDestinations()` in
 * `src/lib/newsletter-reader-files.ts`, which owns reader-facing PDF/archive
 * trimming and blank-to-absent normalization. Components receive the result;
 * they never call a full-issue predicate themselves.
 *
 * This module does not own URL validation or scheme rules, link-gate inputs,
 * row defaults, persistence, authorization, rendering, email copy, routing or
 * fallback copy.
 *
 * A body of only whitespace or `<p></p>` is not a full issue. A PDF or archive
 * link is, even when the body is empty. The panel label still follows readable
 * body copy rather than file presence: an empty body with a PDF attached is an
 * issue summary in the panel, and the file links sit below it on the page.
 */
const MEDIA_BODY = /<(?:img|iframe|video|audio|embed|table|figure)\b/i;

export interface NewsletterIssuePresentation {
  hasReadableBody: boolean;
  hasFile: boolean;
  hasFullIssue: boolean;
  statusLabel: 'Full issue' | 'Issue summary';
  bodyLabel: 'The full issue' | 'Issue summary';
  bodyHeading: 'From the chapter' | 'What this issue covers';
  calloutCta: 'Read the latest bulletin' | 'Read the latest summary';
}

export type NewsletterIssuePresentationInput = NewsletterFileDestinationInput & {
  body?: string | null;
};

export function newsletterIssuePresentation(
  input: NewsletterIssuePresentationInput
): NewsletterIssuePresentation {
  const body = input.body?.trim() ?? '';
  const hasReadableBody =
    Boolean(body) && (Boolean(editorialBodyPlainText(body)) || MEDIA_BODY.test(body));
  const { hasFile } = newsletterFileDestinations({
    pdfUrl: input.pdfUrl,
    archiveUrl: input.archiveUrl,
  });
  const hasFullIssue = hasReadableBody || hasFile;

  return {
    hasReadableBody,
    hasFile,
    hasFullIssue,
    statusLabel: hasFullIssue ? 'Full issue' : 'Issue summary',
    bodyLabel: hasReadableBody ? 'The full issue' : 'Issue summary',
    bodyHeading: hasReadableBody ? 'From the chapter' : 'What this issue covers',
    calloutCta: hasFullIssue ? 'Read the latest bulletin' : 'Read the latest summary',
  };
}
