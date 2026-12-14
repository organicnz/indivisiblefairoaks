// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  NEWSLETTER_LIMITS,
  newsletterInputSchema,
  newsletterIssuePresentation,
  newsletterPublicationLabel,
  newsletterPublicationState,
  normalizeNewsletterTopics,
  slugifyNewsletter,
} from '@/lib/newsletters';

const base = {
  title: 'Summer Action Bulletin',
  date_label: 'July 2026',
  description: 'A short summary of the chapter bulletin.',
};

describe('newsletter contract', () => {
  it('slugifies human titles into a stable public identifier', () => {
    expect(slugifyNewsletter('Summer Action Bulletin & Town Hall!')).toBe(
      'summer-action-bulletin-town-hall'
    );
    expect(slugifyNewsletter('Café Night')).toBe('cafe-night');
    expect(slugifyNewsletter('Søren & Straße')).toBe('soren-strasse');
    expect(slugifyNewsletter('  --  ')).toBe('');
  });

  it('trims, drops empties and removes case-insensitive duplicate topics', () => {
    expect(
      normalizeNewsletterTopics([
        ' Election Defense ',
        'election defense',
        'Election   Defense',
        '',
        'Choir Actions',
        'Café',
        'CAFÉ',
        '  ',
      ])
    ).toEqual(['Election Defense', 'Choir Actions', 'Café']);
    expect(normalizeNewsletterTopics(['Søren', 'Soren'])).toEqual(['Søren']);
  });

  it('defaults topics and trims written fields', () => {
    const parsed = newsletterInputSchema.parse({
      ...base,
      title: '  Summer Action Bulletin  ',
      description: '  A short summary.  ',
    });

    expect(parsed.title).toBe('Summer Action Bulletin');
    expect(parsed.description).toBe('A short summary.');
    expect(parsed.body).toBe('');
    expect(parsed.pdf_url).toBeNull();
    expect(parsed.archive_url).toBeNull();
    expect(parsed.topics).toEqual([]);
    expect(parsed.sort_order).toBe(0);
  });

  it('keeps full-issue text and accepts only durable HTTP links', () => {
    const parsed = newsletterInputSchema.parse({
      ...base,
      body: '  First paragraph.\n\nSecond paragraph.  ',
      pdf_url: ' https://cdn.example.org/bulletin.pdf ',
      archive_url: '',
    });

    expect(parsed.body).toBe('First paragraph.\n\nSecond paragraph.');
    expect(parsed.pdf_url).toBe('https://cdn.example.org/bulletin.pdf');
    expect(parsed.archive_url).toBeNull();

    expect(
      newsletterInputSchema.safeParse({ ...base, pdf_url: 'javascript:alert(1)' }).success
    ).toBe(false);
    expect(
      newsletterInputSchema.safeParse({ ...base, archive_url: '/archive/issue' }).success
    ).toBe(false);
  });

  it('stores block HTML as the full issue without rewriting it', () => {
    const body = '<h2>This month</h2><p>Join the action.</p>';
    const parsed = newsletterInputSchema.parse({ ...base, body: `  ${body}  ` });

    expect(parsed.body).toBe(body);
  });

  it('requires a readable summary and a real publication instant', () => {
    const noSummary = newsletterInputSchema.safeParse({ ...base, description: '   ' });
    expect(noSummary.success).toBe(false);

    const badDate = newsletterInputSchema.safeParse({
      ...base,
      published_at: 'next Tuesday',
    });
    expect(badDate.success).toBe(false);
  });

  it('counts the summary limit by grapheme, not UTF-16 code units', () => {
    const family = '👨‍👩‍👧‍👦';
    const summary = family.repeat(NEWSLETTER_LIMITS.description);
    expect(summary.length).toBeGreaterThan(NEWSLETTER_LIMITS.description);

    expect(newsletterInputSchema.safeParse({ ...base, description: summary }).success).toBe(true);
    expect(
      newsletterInputSchema.safeParse({
        ...base,
        description: family.repeat(NEWSLETTER_LIMITS.description + 1),
      }).success
    ).toBe(false);
  });

  it('counts the full-issue limit by grapheme, not UTF-16 code units', () => {
    const family = '👨‍👩‍👧‍👦';
    const body = family.repeat(NEWSLETTER_LIMITS.body);
    expect(body.length).toBeGreaterThan(NEWSLETTER_LIMITS.body);

    expect(newsletterInputSchema.safeParse({ ...base, body }).success).toBe(true);
    expect(
      newsletterInputSchema.safeParse({
        ...base,
        body: family.repeat(NEWSLETTER_LIMITS.body + 1),
      }).success
    ).toBe(false);
  });

  it('rejects an unbounded topic list', () => {
    const parsed = newsletterInputSchema.safeParse({
      ...base,
      topics: Array.from({ length: NEWSLETTER_LIMITS.topics + 1 }, (_, index) => `Topic ${index}`),
    });
    expect(parsed.success).toBe(false);
  });

  it('derives one issue presentation for the status, body and every CTA', () => {
    expect(newsletterIssuePresentation({ body: '<p>Issue</p>' })).toMatchObject({
      hasReadableBody: true,
      hasFile: false,
      hasFullIssue: true,
      statusLabel: 'Full issue',
      bodyLabel: 'The full issue',
      bodyHeading: 'From the chapter',
      calloutCta: 'Read the latest bulletin',
    });

    expect(newsletterIssuePresentation({ body: '<p></p>' })).toMatchObject({
      hasReadableBody: false,
      hasFile: false,
      hasFullIssue: false,
      statusLabel: 'Issue summary',
      bodyLabel: 'Issue summary',
      bodyHeading: 'What this issue covers',
      calloutCta: 'Read the latest summary',
    });

    // A file makes the record a full issue but not a readable body: the panel
    // label follows the body, while the status and CTAs follow the file.
    expect(newsletterIssuePresentation({ pdfUrl: 'https://example.org/issue.pdf' })).toMatchObject({
      hasReadableBody: false,
      hasFile: true,
      hasFullIssue: true,
      statusLabel: 'Full issue',
      bodyLabel: 'Issue summary',
      calloutCta: 'Read the latest bulletin',
    });

    expect(
      newsletterIssuePresentation({ body: '<p><img src="/issue.png" alt=""></p>' })
    ).toMatchObject({ hasReadableBody: true, hasFullIssue: true });
    expect(newsletterIssuePresentation({ body: '   ' }).hasFullIssue).toBe(false);
    expect(
      newsletterIssuePresentation({ archiveUrl: 'https://example.org/archive' }).hasFullIssue
    ).toBe(true);
    expect(newsletterIssuePresentation({}).hasFullIssue).toBe(false);
  });

  it('treats a future instant as scheduled and a past or null instant as published', () => {
    const now = Date.parse('2026-07-01T12:00:00Z');
    expect(newsletterPublicationState('2026-07-02T00:00:00Z', now)).toBe('scheduled');
    expect(newsletterPublicationState('2026-06-30T00:00:00Z', now)).toBe('published');
    expect(newsletterPublicationState(null, now)).toBe('published');
    expect(newsletterPublicationLabel('2026-07-02T00:00:00Z', now)).toBe('Scheduled');
  });
});
