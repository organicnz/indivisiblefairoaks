// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { normalizeNewsletterPublicRow } from '@/lib/newsletter-public-row';

describe('normalizeNewsletterPublicRow', () => {
  it('keeps present values and every unrelated column in a fresh row', () => {
    const topics = ['Elections', 'Community'];
    const row = {
      slug: 'fall-bulletin',
      title: 'Fall Action Bulletin',
      date_label: 'October 2026',
      description: 'Organizing priorities',
      body: '<p>Hello</p>',
      pdf_url: 'https://example.test/fall.pdf',
      archive_url: 'https://example.test/fall',
      topics,
      sort_order: 10,
      published_at: '2026-10-01T00:00:00Z',
      extra: 'kept',
    };

    const normalized = normalizeNewsletterPublicRow(row);

    expect(normalized).toEqual(row);
    expect(normalized).not.toBe(row);
    expect(normalized.topics).toBe(topics);
    expect(row.body).toBe('<p>Hello</p>');
  });

  it('defaults a missing, null, or non-string body to an empty string without trimming', () => {
    for (const body of [undefined, null, 42, {}, ['<p>x</p>']]) {
      expect(normalizeNewsletterPublicRow({ body }).body).toBe('');
    }
    expect(normalizeNewsletterPublicRow({ body: '' }).body).toBe('');
    expect(normalizeNewsletterPublicRow({ body: '   ' }).body).toBe('   ');
    expect(normalizeNewsletterPublicRow({ body: ' <p>Hi</p> ' }).body).toBe(' <p>Hi</p> ');
  });

  it('normalizes each URL independently when absent, blank, padded, or present', () => {
    for (const value of [undefined, null, '', '   ', 42, {}, ['https://example.test']]) {
      expect(normalizeNewsletterPublicRow({ pdf_url: value }).pdf_url).toBeNull();
      expect(normalizeNewsletterPublicRow({ archive_url: value }).archive_url).toBeNull();
    }

    expect(
      normalizeNewsletterPublicRow({ pdf_url: '  https://example.test/a.pdf  ' }).pdf_url
    ).toBe('  https://example.test/a.pdf  ');
    expect(
      normalizeNewsletterPublicRow({ archive_url: '  https://example.test/archive  ' }).archive_url
    ).toBe('  https://example.test/archive  ');

    expect(
      normalizeNewsletterPublicRow({ pdf_url: 'https://example.test/a.pdf' }).archive_url
    ).toBeNull();
    expect(
      normalizeNewsletterPublicRow({ archive_url: 'https://example.test/archive' }).pdf_url
    ).toBeNull();
    expect(
      normalizeNewsletterPublicRow({
        pdf_url: 'https://example.test/a.pdf',
        archive_url: 'https://example.test/archive',
      })
    ).toMatchObject({
      pdf_url: 'https://example.test/a.pdf',
      archive_url: 'https://example.test/archive',
    });
  });

  it('defaults topics to a fresh empty array and keeps a present array as-is', () => {
    for (const topics of [undefined, null, '', 'Elections', {}, 42]) {
      const normalized = normalizeNewsletterPublicRow({ topics });
      expect(normalized.topics).toEqual([]);
      expect(Array.isArray(normalized.topics)).toBe(true);
    }

    const first = normalizeNewsletterPublicRow({ topics: undefined });
    const second = normalizeNewsletterPublicRow({ topics: undefined });
    expect(first.topics).not.toBe(second.topics);

    const topics = ['Elections', 'Community'];
    expect(normalizeNewsletterPublicRow({ topics }).topics).toBe(topics);
  });

  it('does not sanitize body or validate URLs; those stay with the callers', () => {
    const normalized = normalizeNewsletterPublicRow({
      body: '<p>Hello</p><script>alert(1)</script>',
      pdf_url: 'javascript:alert(1)',
      archive_url: '  relative/path  ',
    });

    expect(normalized.body).toContain('<script>');
    expect(normalized.pdf_url).toBe('javascript:alert(1)');
    expect(normalized.archive_url).toBe('  relative/path  ');
  });
});
