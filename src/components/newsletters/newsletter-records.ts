import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import type { NewsletterRow } from '@/lib/queries/civic';

/**
 * The boundary between a public archive row and the editable bulletin record.
 *
 * The public archive receives cached query rows while the editor modal works
 * with the action-layer record. Converting inline in the list used to repeat
 * the same defaults on open and on save; both directions now go through one
 * normalizer, so a missing body, URL, topic list, sort order or publication
 * timestamp is filled the same way regardless of where the record came from.
 */
function normalizeNewsletterRecord(source: NewsletterRow): NewsletterRow {
  return {
    slug: source.slug,
    title: source.title,
    date_label: source.date_label,
    description: source.description,
    body: source.body ?? '',
    pdf_url: source.pdf_url ?? null,
    archive_url: source.archive_url ?? null,
    topics: Array.isArray(source.topics) ? source.topics : [],
    sort_order: source.sort_order ?? 10,
    published_at: source.published_at ?? null,
  };
}

export function newsletterRecordFromRow(row: NewsletterRow): CivicNewsletterRecord {
  return normalizeNewsletterRecord(row);
}

/** Project a saved editor record back into the public archive row shape. */
export function newsletterRowFromRecord(record: CivicNewsletterRecord): NewsletterRow {
  return normalizeNewsletterRecord(record);
}
