// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  newsletterRecordFromRow,
  newsletterRowFromRecord,
} from '@/components/newsletters/newsletter-records';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import type { NewsletterRow } from '@/lib/queries/civic';

const row: NewsletterRow = {
  slug: 'summer-bulletin',
  title: 'Summer Bulletin',
  date_label: 'July 2026',
  description: 'Summer organizing update.',
  body: '<p>The full summer issue.</p>',
  pdf_url: 'https://example.org/summer.pdf',
  archive_url: 'https://example.org/archive/summer',
  topics: ['Election Defense'],
  sort_order: 10,
  published_at: '2026-07-01T00:00:00.000Z',
};

const record: CivicNewsletterRecord = {
  ...row,
  body: '<p>The full summer issue.</p>',
  pdf_url: 'https://example.org/summer.pdf',
  archive_url: 'https://example.org/archive/summer',
  created_at: '2026-06-01T00:00:00.000Z',
};

describe('newsletter record boundary', () => {
  it('maps a public archive row to the editable record without losing fields', () => {
    expect(newsletterRecordFromRow(row)).toEqual({
      slug: 'summer-bulletin',
      title: 'Summer Bulletin',
      date_label: 'July 2026',
      description: 'Summer organizing update.',
      body: '<p>The full summer issue.</p>',
      pdf_url: 'https://example.org/summer.pdf',
      archive_url: 'https://example.org/archive/summer',
      topics: ['Election Defense'],
      sort_order: 10,
      published_at: '2026-07-01T00:00:00.000Z',
    });
  });

  it('fills the editor defaults for missing optional row fields', () => {
    const sparse = {
      slug: 'legacy-bulletin',
      title: 'Legacy Bulletin',
      date_label: 'June 2026',
      description: 'Archived summary.',
      topics: undefined,
      sort_order: undefined,
      published_at: null,
    } as unknown as NewsletterRow;

    expect(newsletterRecordFromRow(sparse)).toMatchObject({
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
      sort_order: 10,
      published_at: null,
    });
  });

  it('projects a saved record back to the archive row with normalized defaults', () => {
    expect(newsletterRowFromRecord(record)).toEqual(row);

    const saved = {
      ...record,
      body: undefined,
      pdf_url: undefined,
      archive_url: undefined,
      topics: undefined,
      sort_order: undefined,
      published_at: null,
    } as unknown as CivicNewsletterRecord;

    expect(newsletterRowFromRecord(saved)).toMatchObject({
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
      sort_order: 10,
      published_at: null,
    });
  });
});
