import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import { instantToPacificInput } from '@/lib/calendar-time';
import { parseNewsletterTopicInput } from '@/lib/news-text';
import {
  type NewsletterInput,
  type NewsletterPayload,
  newsletterInputSchema,
  normalizeNewsletterTopics,
} from '@/lib/newsletters';

/**
 * The editable bulletin document.
 *
 * The modal used to own this shape, its blank/loaded conversion, and a second
 * copy of the write rules. Keeping them here makes the modal a composition and
 * lets the same rules be tested without a DOM.
 */
export interface NewsletterDraft {
  title: string;
  slug: string;
  dateLabel: string;
  description: string;
  body: string;
  pdfUrl: string;
  archiveUrl: string;
  topics: string[];
  sortOrder: number;
  publishedAt: string;
}

/** The current issue label shown on a new bulletin. */
function currentIssueLabel(now: Date): string {
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'America/Los_Angeles',
  }).format(now);
}

function blankDraft(): NewsletterDraft {
  return {
    title: '',
    slug: '',
    dateLabel: '',
    description: '',
    body: '',
    pdfUrl: '',
    archiveUrl: '',
    topics: [],
    sortOrder: 10,
    publishedAt: '',
  };
}

/** A new bulletin starts with the current issue label and publication time. */
export function newNewsletterDraft(now = new Date()): NewsletterDraft {
  return {
    ...blankDraft(),
    dateLabel: currentIssueLabel(now),
    publishedAt: instantToPacificInput(now.toISOString()),
  };
}

/** The editable document for an existing row. */
export function newsletterDraftFrom(newsletter: CivicNewsletterRecord): NewsletterDraft {
  return {
    title: newsletter.title || '',
    slug: newsletter.slug || '',
    dateLabel: newsletter.date_label || '',
    description: newsletter.description || '',
    body: newsletter.body || '',
    pdfUrl: newsletter.pdf_url || '',
    archiveUrl: newsletter.archive_url || '',
    topics: Array.isArray(newsletter.topics) ? newsletter.topics : [],
    sortOrder: newsletter.sort_order ?? 10,
    publishedAt: instantToPacificInput(newsletter.published_at),
  };
}

/**
 * The one client-side payload builder.
 *
 * `original_slug` is the row being edited, never the new slug; the server uses
 * it to find the row when a bulletin is renamed.
 */
export function newsletterDraftToInput(
  draft: NewsletterDraft,
  topics: string[],
  publishedAt: string | null,
  originalSlug?: string
): NewsletterInput {
  return {
    ...(originalSlug ? { original_slug: originalSlug } : {}),
    slug: draft.slug.trim() || undefined,
    title: draft.title.trim(),
    date_label: draft.dateLabel.trim(),
    description: draft.description.trim(),
    body: draft.body,
    pdf_url: draft.pdfUrl.trim() || null,
    archive_url: draft.archiveUrl.trim() || null,
    topics,
    sort_order: draft.sortOrder,
    // A blank field means "publish now"; the server fills the timestamp. An
    // invalid non-empty value is rejected below before the payload reaches the
    // server. Keeping `null` here makes validation a pure function of the draft.
    published_at: draft.publishedAt.trim() ? publishedAt : null,
  };
}

/**
 * The server contract, checked on the client before a write.
 *
 * This is deliberately `newsletterInputSchema`, not a second set of `if`
 * statements. The modal and the action cannot disagree about a title, a date,
 * the body grapheme ceiling, a URL or the topic count.
 */
export function validateNewsletterDraft(
  draft: NewsletterDraft,
  topics: string[],
  publishedAt: string | null
): string | null {
  if (draft.publishedAt.trim() && !publishedAt) {
    return 'Choose a valid publication date and time.';
  }
  const parsed = newsletterInputSchema.safeParse(
    newsletterDraftToInput(draft, topics, publishedAt)
  );
  if (parsed.success) return null;
  const issue = parsed.error.issues[0];
  if (!issue) return 'The bulletin is not ready to save.';
  // The schema is still the single contract. Only its terse required-field
  // messages are translated; every limit and URL message is already the one
  // the server would return.
  if (issue.message === 'Title is required') return 'Give the bulletin a title.';
  if (issue.message === 'Issue / date label is required') {
    return 'Add an issue label, such as “June 2026”.';
  }
  if (issue.message === 'A short summary is required') {
    return 'Write a short summary for the archive card.';
  }
  return issue.message;
}

/** Parse the payload after validation. Throws only if the two disagree. */
export function parseNewsletterDraft(
  draft: NewsletterDraft,
  topics: string[],
  publishedAt: string | null,
  originalSlug?: string
): NewsletterPayload {
  return newsletterInputSchema.parse(
    newsletterDraftToInput(draft, topics, publishedAt, originalSlug)
  );
}

/**
 * The document the server stored, for the shared session's saved baseline.
 * The write trims text, so the modal must not stay dirty after success.
 */
export function savedNewsletterDraft(
  draft: NewsletterDraft,
  payload: NewsletterPayload
): NewsletterDraft {
  return {
    ...draft,
    title: payload.title,
    dateLabel: payload.date_label,
    description: payload.description,
    body: payload.body,
    pdfUrl: payload.pdf_url ?? '',
    archiveUrl: payload.archive_url ?? '',
    topics: payload.topics,
    sortOrder: payload.sort_order,
  };
}

/** Merge a typed topic list with the stored chips, through the shared rules. */
export function mergedNewsletterTopics(draft: NewsletterDraft, input: string): string[] {
  return normalizeNewsletterTopics([...draft.topics, ...parseNewsletterTopicInput(input)]);
}
