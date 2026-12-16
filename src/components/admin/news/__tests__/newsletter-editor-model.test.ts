// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  mergedNewsletterTopics,
  type NewsletterDraft,
  newNewsletterDraft,
  newsletterDraftFrom,
  parseNewsletterDraft,
  savedNewsletterDraft,
  validateNewsletterDraft,
} from '@/components/admin/news/newsletter-editor-model';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import { NEWSLETTER_LIMITS } from '@/lib/newsletters';

const record: CivicNewsletterRecord = {
  slug: 'summer-bulletin',
  title: 'Summer Bulletin',
  date_label: 'July 2026',
  description: 'Summer organizing update.',
  body: 'The full summer issue text.',
  pdf_url: 'https://example.org/summer.pdf',
  archive_url: 'https://example.org/archive/summer',
  topics: ['Election Defense'],
  sort_order: 10,
  published_at: '2026-07-01T00:00:00Z',
};

function draft(patch: Partial<NewsletterDraft> = {}): NewsletterDraft {
  return { ...newsletterDraftFrom(record), ...patch };
}

const publishedAt = '2026-07-01T00:00:00.000Z';

describe('newsletter editor model', () => {
  it('maps a row into the editable document and back to a payload', () => {
    const loaded = newsletterDraftFrom(record);
    expect(loaded.title).toBe('Summer Bulletin');
    expect(loaded.dateLabel).toBe('July 2026');
    expect(loaded.topics).toEqual(['Election Defense']);
    expect(loaded.publishedAt).toBe('2026-06-30T17:00');

    const payload = parseNewsletterDraft(loaded, loaded.topics, publishedAt, record.slug);
    expect(payload.title).toBe('Summer Bulletin');
    expect(payload.original_slug).toBe('summer-bulletin');
    expect(payload.body).toBe('The full summer issue text.');
    expect(payload.pdf_url).toBe('https://example.org/summer.pdf');
    expect(payload.published_at).toBe(publishedAt);
  });

  it('starts a new issue with the current Pacific label and time', () => {
    const fresh = newNewsletterDraft(new Date('2026-07-15T19:00:00.000Z'));
    expect(fresh.dateLabel).toBe('July 2026');
    expect(fresh.publishedAt).not.toBe('');
    expect(fresh.sortOrder).toBe(10);
  });

  it('keeps the issue label in the previous Pacific month across a UTC month boundary', () => {
    const fresh = newNewsletterDraft(new Date('2026-08-01T06:00:00.000Z'));
    expect(fresh.dateLabel).toBe('July 2026');
    expect(fresh.publishedAt).toBe('2026-07-31T23:00');
  });

  it('uses the server newsletter contract for the write rules', () => {
    expect(validateNewsletterDraft(draft(), ['Election Defense'], publishedAt)).toBeNull();

    expect(validateNewsletterDraft(draft({ title: '  ' }), [], publishedAt)).toBe(
      'Give the bulletin a title.'
    );
    expect(validateNewsletterDraft(draft({ description: '  ' }), [], publishedAt)).toBe(
      'Write a short summary for the archive card.'
    );
    expect(validateNewsletterDraft(draft({ dateLabel: '  ' }), [], publishedAt)).toBe(
      'Add an issue label, such as “June 2026”.'
    );
    expect(
      validateNewsletterDraft(
        draft({ body: 'x'.repeat(NEWSLETTER_LIMITS.body + 1) }),
        [],
        publishedAt
      )
    ).toContain('characters or fewer');
    expect(
      validateNewsletterDraft(
        draft(),
        Array.from({ length: NEWSLETTER_LIMITS.topics + 1 }, (_, index) => `Topic ${index}`),
        publishedAt
      )
    ).toBe(`Use ${NEWSLETTER_LIMITS.topics} topics or fewer`);
  });

  it('rejects a non-empty publication time that cannot be parsed', () => {
    expect(validateNewsletterDraft(draft({ publishedAt: 'next Tuesday' }), [], null)).toBe(
      'Choose a valid publication date and time.'
    );
  });

  it('treats a blank publication time as publish-now without reading the clock', () => {
    const payload = parseNewsletterDraft(draft({ publishedAt: '' }), [], null);
    expect(payload.published_at).toBeNull();
    expect(validateNewsletterDraft(draft({ publishedAt: '' }), [], null)).toBeNull();
  });

  it('adopts the normalized payload as the saved baseline', () => {
    const loaded = draft({
      title: '  Summer Bulletin  ',
      description: '  Update.  ',
      body: '  <p>Issue.</p>  ',
      topics: [' Election Defense ', 'election defense'],
    });
    const payload = parseNewsletterDraft(loaded, loaded.topics, publishedAt, record.slug);
    const saved = savedNewsletterDraft(loaded, payload);

    expect(saved.title).toBe('Summer Bulletin');
    expect(saved.description).toBe('Update.');
    expect(saved.body).toBe('<p>Issue.</p>');
    expect(saved.topics).toEqual(['Election Defense']);
    expect(saved.pdfUrl).toBe('https://example.org/summer.pdf');
  });

  it('normalizes a pasted topic list before merging it', () => {
    expect(mergedNewsletterTopics(draft(), ' Choir Actions, choir actions , Café ')).toEqual([
      'Election Defense',
      'Choir Actions',
      'Café',
    ]);
  });
});
