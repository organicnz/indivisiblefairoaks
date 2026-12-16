// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LinkCheckClient } from '@/lib/link-check';

const { mockEnforceContentLinks, mockBuildBulletinBroadcast } = vi.hoisted(() => ({
  mockEnforceContentLinks: vi.fn(),
  mockBuildBulletinBroadcast: vi.fn(),
}));

vi.mock('@/lib/env', () => ({
  env: {
    NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
    NEXT_PUBLIC_SITE_URL: 'https://test.indivisiblefairoaks.org',
    RESEND_API_KEY: 're_test_key',
    RESEND_FROM_EMAIL: 'contact@indivisiblefairoaks.org',
  },
}));

vi.mock('@/lib/e2e-mode', () => ({
  isE2EMode: () => false,
}));

vi.mock('@/lib/email', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/email')>();
  return { ...actual, sendEmail: vi.fn() };
});

vi.mock('@/lib/link-check', () => ({
  enforceContentLinks: (...args: unknown[]) => mockEnforceContentLinks(...args),
}));

vi.mock('@/lib/newsletter-subscription', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/newsletter-subscription')>();
  return {
    ...actual,
    buildBulletinBroadcast: (...args: Parameters<typeof actual.buildBulletinBroadcast>) => {
      mockBuildBulletinBroadcast(...args);
      return actual.buildBulletinBroadcast(...args);
    },
  };
});

import { prepareBulletinBroadcast } from '@/lib/newsletter-broadcast';

const adminClient = {} as LinkCheckClient;
const PDF = 'https://example.org/issue.pdf';
const ARCHIVE = 'https://example.org/archive/issue';
const source = {
  title: '  November Bulletin  ',
  dateLabel: 'November 2026',
  description: 'What we are doing this month.',
  body: 'The full issue.',
  pdfUrl: PDF,
  archiveUrl: ARCHIVE,
  slug: 'november-bulletin',
};

describe('prepareBulletinBroadcast', () => {
  beforeEach(() => {
    mockEnforceContentLinks.mockReset();
    mockEnforceContentLinks.mockResolvedValue({ ok: true });
    mockBuildBulletinBroadcast.mockClear();
  });

  it('runs the send-verb gate with raw source fields and builds the email on success', async () => {
    const result = await prepareBulletinBroadcast({
      adminClient,
      source,
      allowBrokenLinks: true,
    });

    expect(mockEnforceContentLinks).toHaveBeenCalledTimes(1);
    expect(mockEnforceContentLinks).toHaveBeenCalledWith(adminClient, {
      body: 'The full issue.',
      status: 'publish',
      allowBrokenLinks: true,
      ownSlug: '',
      write: 'send',
      attachments: [
        { url: PDF, label: 'PDF' },
        { url: ARCHIVE, label: 'Archive' },
      ],
    });
    expect(mockBuildBulletinBroadcast).toHaveBeenCalledTimes(1);
    expect(mockBuildBulletinBroadcast).toHaveBeenCalledWith(source);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.subject).toBe('Chapter Bulletin: November Bulletin');
    expect(result.body).toContain('November 2026');
    expect(result.body).toContain('What we are doing this month.');
    expect(result.body).toContain('The full issue.');
    expect(result.body).toContain(`PDF: ${PDF}`);
    expect(result.body).toContain(`Archive: ${ARCHIVE}`);
    expect(result.body).toContain(
      'Read this issue online: https://test.indivisiblefairoaks.org/newsletters/november-bulletin'
    );
  });

  it('forwards an omitted, false or true override flag unchanged', async () => {
    await prepareBulletinBroadcast({ adminClient, source });
    await prepareBulletinBroadcast({ adminClient, source, allowBrokenLinks: false });
    await prepareBulletinBroadcast({ adminClient, source, allowBrokenLinks: true });

    const flags = mockEnforceContentLinks.mock.calls.map(
      ([, input]) => (input as { allowBrokenLinks?: boolean }).allowBrokenLinks
    );
    expect(flags).toEqual([undefined, false, true]);
  });

  it('keeps a PDF-only source independent, passes raw URLs to the gate and trims the email line', async () => {
    const paddedPdf = `  ${PDF}  `;
    const result = await prepareBulletinBroadcast({
      adminClient,
      source: {
        ...source,
        title: 'PDF-only issue',
        body: null,
        pdfUrl: paddedPdf,
        archiveUrl: undefined,
        slug: 'pdf-only-issue',
      },
    });

    expect(mockEnforceContentLinks).toHaveBeenCalledWith(adminClient, {
      body: '',
      status: 'publish',
      allowBrokenLinks: undefined,
      ownSlug: '',
      write: 'send',
      attachments: [
        { url: paddedPdf, label: 'PDF' },
        { url: undefined, label: 'Archive' },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.body).toContain(`PDF: ${PDF}`);
    expect(result.body).not.toContain('Archive:');
    expect(result.body).not.toContain('The full issue.');
  });

  it('keeps an Archive-only source independent and omits both email file lines when neither exists', async () => {
    const archiveOnly = await prepareBulletinBroadcast({
      adminClient,
      source: {
        ...source,
        title: 'Archive-only issue',
        body: undefined,
        pdfUrl: null,
        archiveUrl: ARCHIVE,
        slug: 'archive-only-issue',
      },
    });

    expect(mockEnforceContentLinks).toHaveBeenNthCalledWith(1, adminClient, {
      body: '',
      status: 'publish',
      allowBrokenLinks: undefined,
      ownSlug: '',
      write: 'send',
      attachments: [
        { url: null, label: 'PDF' },
        { url: ARCHIVE, label: 'Archive' },
      ],
    });
    expect(archiveOnly.ok).toBe(true);
    if (archiveOnly.ok) {
      expect(archiveOnly.body).toContain(`Archive: ${ARCHIVE}`);
      expect(archiveOnly.body).not.toContain('PDF:');
    }

    const noFiles = await prepareBulletinBroadcast({
      adminClient,
      source: {
        ...source,
        title: 'Text-only issue',
        pdfUrl: undefined,
        archiveUrl: undefined,
        slug: 'text-only-issue',
      },
    });

    expect(mockEnforceContentLinks).toHaveBeenNthCalledWith(2, adminClient, {
      body: 'The full issue.',
      status: 'publish',
      allowBrokenLinks: undefined,
      ownSlug: '',
      write: 'send',
      attachments: [
        { url: undefined, label: 'PDF' },
        { url: undefined, label: 'Archive' },
      ],
    });
    expect(noFiles.ok).toBe(true);
    if (noFiles.ok) {
      expect(noFiles.body).not.toContain('PDF:');
      expect(noFiles.body).not.toContain('Archive:');
    }
  });

  it('returns a refused gate error unchanged without email fields', async () => {
    mockEnforceContentLinks.mockResolvedValueOnce({
      ok: false,
      kind: 'refused',
      error: 'Not sent: the link to /not-a-page is missing.',
    });

    const result = await prepareBulletinBroadcast({ adminClient, source });

    expect(result).toEqual({
      ok: false,
      error: 'Not sent: the link to /not-a-page is missing.',
    });
    expect(mockBuildBulletinBroadcast).not.toHaveBeenCalled();
  });

  it('returns an unreadable gate error unchanged', async () => {
    mockEnforceContentLinks.mockResolvedValueOnce({
      ok: false,
      kind: 'unreadable',
      error: 'Could not check links right now. Nothing was sent.',
    });

    const result = await prepareBulletinBroadcast({ adminClient, source });

    expect(result).toEqual({
      ok: false,
      error: 'Could not check links right now. Nothing was sent.',
    });
    expect(mockBuildBulletinBroadcast).not.toHaveBeenCalled();
  });

  it('propagates a gate rejection without returning an email', async () => {
    mockEnforceContentLinks.mockRejectedValueOnce(new Error('gate lookup crashed'));

    await expect(prepareBulletinBroadcast({ adminClient, source })).rejects.toThrow(
      'gate lookup crashed'
    );
    expect(mockBuildBulletinBroadcast).not.toHaveBeenCalled();
  });
});
