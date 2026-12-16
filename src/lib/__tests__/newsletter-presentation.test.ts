// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { newsletterIssuePresentation } from '@/lib/newsletter-presentation';

describe('newsletter issue presentation', () => {
  it('derives one presentation for the status, body and every CTA', () => {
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
    // label follows the body, while the status and CTA follow the file.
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

  it('delegates file presence to the shared reader destination rule', () => {
    expect(newsletterIssuePresentation({ pdfUrl: '   ', archiveUrl: '\n\t' })).toMatchObject({
      hasFile: false,
      hasFullIssue: false,
      statusLabel: 'Issue summary',
      calloutCta: 'Read the latest summary',
    });

    expect(
      newsletterIssuePresentation({ pdfUrl: '  https://example.org/issue.pdf  ' })
    ).toMatchObject({
      hasFile: true,
      hasFullIssue: true,
      statusLabel: 'Full issue',
      calloutCta: 'Read the latest bulletin',
    });

    expect(
      newsletterIssuePresentation({ archiveUrl: '  https://example.org/archive  ' })
    ).toMatchObject({ hasFile: true, hasFullIssue: true });

    expect(
      newsletterIssuePresentation({
        body: '   ',
        pdfUrl: '  https://example.org/issue.pdf  ',
        archiveUrl: '  https://example.org/archive  ',
      })
    ).toMatchObject({
      hasReadableBody: false,
      hasFile: true,
      hasFullIssue: true,
      bodyLabel: 'Issue summary',
    });
  });
});
