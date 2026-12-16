// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  bulletinLinkAttachments,
  bulletinLinkCheckInput,
  bulletinLinkGateInput,
} from '@/lib/newsletter-links';

const PDF = 'https://indivisiblefairoaks.org/uploads/issue.pdf';
const ARCHIVE = 'https://indivisiblefairoaks.org/uploads/archive.pdf';

describe('bulletinLinkAttachments', () => {
  it('returns the PDF and Archive destinations in order with their labels', () => {
    expect(bulletinLinkAttachments({ pdfUrl: PDF, archiveUrl: ARCHIVE })).toEqual([
      { url: PDF, label: 'PDF' },
      { url: ARCHIVE, label: 'Archive' },
    ]);
  });

  it('keeps each independent destination when the other is empty', () => {
    expect(bulletinLinkAttachments({ pdfUrl: PDF, archiveUrl: null })).toEqual([
      { url: PDF, label: 'PDF' },
      { url: null, label: 'Archive' },
    ]);
    expect(bulletinLinkAttachments({ pdfUrl: null, archiveUrl: ARCHIVE })).toEqual([
      { url: null, label: 'PDF' },
      { url: ARCHIVE, label: 'Archive' },
    ]);
    expect(bulletinLinkAttachments({})).toEqual([
      { url: undefined, label: 'PDF' },
      { url: undefined, label: 'Archive' },
    ]);
  });

  it('passes raw values through without trimming so delegated gates keep their empty handling', () => {
    expect(bulletinLinkAttachments({ pdfUrl: '  ', archiveUrl: ' \t ' })).toEqual([
      { url: '  ', label: 'PDF' },
      { url: ' \t ', label: 'Archive' },
    ]);
  });
});

describe('bulletinLinkGateInput', () => {
  it('builds the editor gate input with an empty slug and both attachments', () => {
    expect(
      bulletinLinkGateInput({ body: '<p>Issue</p>', pdfUrl: PDF, archiveUrl: ARCHIVE })
    ).toEqual({
      body: '<p>Issue</p>',
      slug: '',
      attachments: [
        { url: PDF, label: 'PDF' },
        { url: ARCHIVE, label: 'Archive' },
      ],
    });
  });

  it('normalizes a missing body and keeps each destination independently', () => {
    expect(bulletinLinkGateInput({ body: null, pdfUrl: PDF })).toEqual({
      body: '',
      slug: '',
      attachments: [
        { url: PDF, label: 'PDF' },
        { url: undefined, label: 'Archive' },
      ],
    });
    expect(bulletinLinkGateInput({ archiveUrl: ARCHIVE })).toEqual({
      body: '',
      slug: '',
      attachments: [
        { url: undefined, label: 'PDF' },
        { url: ARCHIVE, label: 'Archive' },
      ],
    });
  });
});

describe('bulletinLinkCheckInput', () => {
  it('builds a publish gate input that defaults to the save verb', () => {
    expect(
      bulletinLinkCheckInput({
        body: '<p>Issue</p>',
        pdfUrl: PDF,
        archiveUrl: ARCHIVE,
        allowBrokenLinks: undefined,
      })
    ).toEqual({
      body: '<p>Issue</p>',
      status: 'publish',
      allowBrokenLinks: undefined,
      ownSlug: '',
      write: 'save',
      attachments: [
        { url: PDF, label: 'PDF' },
        { url: ARCHIVE, label: 'Archive' },
      ],
    });
  });

  it('keeps the send verb and the literal override flag', () => {
    expect(
      bulletinLinkCheckInput({
        body: null,
        allowBrokenLinks: true,
        write: 'send',
      })
    ).toEqual({
      body: '',
      status: 'publish',
      allowBrokenLinks: true,
      ownSlug: '',
      write: 'send',
      attachments: [
        { url: undefined, label: 'PDF' },
        { url: undefined, label: 'Archive' },
      ],
    });
  });

  it('keeps a false override and each destination independently', () => {
    expect(
      bulletinLinkCheckInput({
        body: undefined,
        pdfUrl: PDF,
        allowBrokenLinks: false,
        write: 'save',
      })
    ).toEqual({
      body: '',
      status: 'publish',
      allowBrokenLinks: false,
      ownSlug: '',
      write: 'save',
      attachments: [
        { url: PDF, label: 'PDF' },
        { url: undefined, label: 'Archive' },
      ],
    });
    expect(bulletinLinkCheckInput({ archiveUrl: ARCHIVE }).attachments).toEqual([
      { url: undefined, label: 'PDF' },
      { url: ARCHIVE, label: 'Archive' },
    ]);
  });
});
