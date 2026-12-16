// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { newsletterFileDestinations } from '@/lib/newsletter-reader-files';

describe('newsletterFileDestinations', () => {
  it('treats missing, null, empty and whitespace-only destinations as absent', () => {
    expect(newsletterFileDestinations({})).toEqual({
      pdfUrl: null,
      archiveUrl: null,
      hasFile: false,
    });
    expect(newsletterFileDestinations({ pdfUrl: null, archiveUrl: undefined })).toEqual({
      pdfUrl: null,
      archiveUrl: null,
      hasFile: false,
    });
    expect(newsletterFileDestinations({ pdfUrl: '', archiveUrl: '   ' })).toEqual({
      pdfUrl: null,
      archiveUrl: null,
      hasFile: false,
    });
    expect(newsletterFileDestinations({ pdfUrl: '\t\n', archiveUrl: '\u00a0' })).toEqual({
      pdfUrl: null,
      archiveUrl: null,
      hasFile: false,
    });
  });

  it('trims each destination independently and reports presence', () => {
    expect(newsletterFileDestinations({ pdfUrl: '  https://example.org/issue.pdf  ' })).toEqual({
      pdfUrl: 'https://example.org/issue.pdf',
      archiveUrl: null,
      hasFile: true,
    });
    expect(newsletterFileDestinations({ archiveUrl: '  https://example.org/archive  ' })).toEqual({
      pdfUrl: null,
      archiveUrl: 'https://example.org/archive',
      hasFile: true,
    });
    expect(
      newsletterFileDestinations({
        pdfUrl: null,
        archiveUrl: '  https://example.org/archive  ',
      })
    ).toEqual({
      pdfUrl: null,
      archiveUrl: 'https://example.org/archive',
      hasFile: true,
    });
    expect(
      newsletterFileDestinations({
        pdfUrl: '  https://example.org/issue.pdf  ',
        archiveUrl: null,
      })
    ).toEqual({
      pdfUrl: 'https://example.org/issue.pdf',
      archiveUrl: null,
      hasFile: true,
    });
    expect(
      newsletterFileDestinations({
        pdfUrl: '  https://example.org/issue.pdf  ',
        archiveUrl: '  https://example.org/archive  ',
      })
    ).toEqual({
      pdfUrl: 'https://example.org/issue.pdf',
      archiveUrl: 'https://example.org/archive',
      hasFile: true,
    });
  });

  it('passes non-empty destinations through without validating or rewriting them', () => {
    expect(
      newsletterFileDestinations({
        pdfUrl: ' /uploads/issue.pdf ',
        archiveUrl: '  https://example.org/a b  ',
      })
    ).toEqual({
      pdfUrl: '/uploads/issue.pdf',
      archiveUrl: 'https://example.org/a b',
      hasFile: true,
    });
  });
});
