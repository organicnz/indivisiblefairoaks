import { editorialBodyPlainText } from '@/lib/editorial-body';

/**
 * The one bulletin issue presentation.
 *
 * This is the reader-facing layer, deliberately separate from
 * `src/lib/newsletters.ts`, which owns the write contract. The masthead status
 * row, the issue body panel, the archive card and the `/news` latest-bulletin
 * callout all ask the same questions: does this record carry a readable body,
 * does it carry a file, and does that add up to a full issue? They used to
 * answer separately, which is how the page's status and the preview's body
 * label could disagree. This derivation is the single owner of that rule and of
 * the labels that follow from it. Components receive the result; they never
 * call a full-issue predicate themselves.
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

export function newsletterIssuePresentation(input: {
  body?: string | null;
  pdfUrl?: string | null;
  archiveUrl?: string | null;
}): NewsletterIssuePresentation {
  const body = input.body?.trim() ?? '';
  const hasReadableBody =
    Boolean(body) && (Boolean(editorialBodyPlainText(body)) || MEDIA_BODY.test(body));
  const hasFile = Boolean(input.pdfUrl?.trim() || input.archiveUrl?.trim());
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
