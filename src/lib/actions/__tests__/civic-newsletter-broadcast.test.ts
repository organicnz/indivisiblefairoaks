// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { publicEnv } from '@/lib/public-env';
import {
  getCivicNewsletterAudience,
  sendCivicNewsletterBroadcast,
  sendCivicNewsletterTest,
} from '../civic-newsletter-broadcast';

const {
  mockFrom,
  mockMaybeSingle,
  mockRequireAdmin,
  mockSendBroadcast,
  mockSendSelfTest,
  mockCount,
  mockBlocked,
  mockStorageList,
} = vi.hoisted(() => {
  const mockMaybeSingle = vi.fn();
  const mockStorageList = vi.fn();
  const mockFrom = vi.fn((table: string) => {
    if (table === 'content') {
      return {
        select: vi.fn(() => ({
          eq: vi.fn(() => ({
            order: vi.fn(() => ({
              range: vi.fn(async () => ({ data: [], error: null })),
            })),
          })),
        })),
      };
    }
    if (table === 'content_redirects') {
      return {
        select: vi.fn(() => ({
          order: vi.fn(() => ({
            range: vi.fn(async () => ({ data: [], error: null })),
          })),
        })),
      };
    }
    return {
      select: vi.fn(() => ({
        eq: vi.fn(() => ({
          maybeSingle: mockMaybeSingle,
        })),
      })),
    };
  });
  const mockRequireAdmin = vi.fn();
  const mockSendBroadcast = vi.fn();
  const mockSendSelfTest = vi.fn();
  const mockCount = vi.fn();
  const mockBlocked = vi.fn();
  return {
    mockFrom,
    mockMaybeSingle,
    mockRequireAdmin,
    mockSendBroadcast,
    mockSendSelfTest,
    mockCount,
    mockBlocked,
    mockStorageList,
  };
});

vi.mock('@/lib/env', () => ({
  env: {
    NEXT_PUBLIC_SUPABASE_URL: 'https://test.supabase.co',
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'test-key',
    NEXT_PUBLIC_SITE_URL: 'https://test.indivisiblefairoaks.org',
  },
}));

vi.mock('@/lib/admin-auth', () => ({
  requireAdmin: (...args: unknown[]) => mockRequireAdmin(...args),
}));

vi.mock('@/lib/actions/crm/broadcasts', () => ({
  sendCRMBroadcast: (...args: unknown[]) => mockSendBroadcast(...args),
  sendCRMBroadcastSelfTest: (...args: unknown[]) => mockSendSelfTest(...args),
  getBroadcastRecipientCount: (...args: unknown[]) => mockCount(...args),
}));

vi.mock('@/lib/actions/crm/shared', () => ({
  sendBlockedInE2E: () => mockBlocked(),
}));

const newsletter = {
  slug: 'november-bulletin',
  title: 'November Bulletin',
  date_label: 'November 2026',
  description: 'What we are doing this month.',
  body: 'The full issue.',
  pdf_url: 'https://example.org/issue.pdf',
  archive_url: null,
  published_at: '2026-11-01T00:00:00Z',
};

const DEAD_PATH = '/not-a-page';
const BROKEN_BODY = `<p>Read <a href="${DEAD_PATH}">the plan</a>.</p>`;
const MISSING_PDF = 'https://indivisiblefairoaks.org/uploads/deleted-issue.pdf';
const MISSING_ARCHIVE = 'https://indivisiblefairoaks.org/uploads/deleted-archive.pdf';
const VALID_PUBLIC_FILE = 'https://indivisiblefairoaks.org/icon-512.png';
const STORAGE_PDF = `${publicEnv.NEXT_PUBLIC_SUPABASE_URL.replace(/\/+$/, '')}/storage/v1/object/public/media/crm/deleted-issue.pdf`;

describe('sendCivicNewsletterTest', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBlocked.mockReturnValue(null);
    mockStorageList.mockReset();
    mockStorageList.mockResolvedValue({ data: [], error: null });
    mockRequireAdmin.mockResolvedValue({
      adminClient: { from: mockFrom, storage: { from: () => ({ list: mockStorageList }) } },
    });
    mockSendSelfTest.mockResolvedValue({ success: true, recipient: 'admin@example.org' });
  });

  it('refuses in an E2E build before validating or sending', async () => {
    mockBlocked.mockReturnValue({ success: false, error: 'Sending is disabled in test builds.' });

    const result = await sendCivicNewsletterTest({
      title: 'Bulletin',
      dateLabel: 'November',
      description: 'Summary',
    });

    expect(result).toEqual({ success: false, error: 'Sending is disabled in test builds.' });
    expect(mockSendSelfTest).not.toHaveBeenCalled();
  });

  it.each([
    [
      { title: '', dateLabel: 'November', description: 'Summary' },
      'Give the bulletin a title before sending.',
    ],
    [
      { title: 'x'.repeat(201), dateLabel: 'November', description: 'Summary' },
      'Titles are limited to 200 characters.',
    ],
    [
      { title: 'Bulletin', dateLabel: '', description: 'Summary' },
      'Add the issue or date label before sending.',
    ],
    [
      { title: 'Bulletin', dateLabel: 'x'.repeat(101), description: 'Summary' },
      'Issue labels are limited to 100 characters.',
    ],
    [
      { title: 'Bulletin', dateLabel: 'November', description: '' },
      'Add a short summary before sending.',
    ],
    [
      { title: 'Bulletin', dateLabel: 'November', description: 'x'.repeat(2001) },
      'Summaries are limited to 2000 characters.',
    ],
    [
      {
        title: 'Bulletin',
        dateLabel: 'November',
        description: 'Summary',
        body: 'x'.repeat(100_001),
      },
      'The full issue is limited to 100000 characters.',
    ],
  ])('validates the draft before sending: %j', async (draft, message) => {
    const result = await sendCivicNewsletterTest(draft);
    expect(result).toEqual({ success: false, error: message });
    expect(mockSendSelfTest).not.toHaveBeenCalled();
  });

  it('builds the same issue body and delegates the test to the CRM self-test path', async () => {
    const result = await sendCivicNewsletterTest({
      title: '  November Bulletin  ',
      dateLabel: 'November 2026',
      description: 'What we are doing this month.',
      body: 'The full issue.',
      pdfUrl: 'https://example.org/issue.pdf',
      slug: 'november-bulletin',
    });

    expect(result).toEqual({ success: true, testRecipient: 'admin@example.org' });
    expect(mockSendSelfTest).toHaveBeenCalledTimes(1);
    const payload = mockSendSelfTest.mock.calls[0][0] as { subject: string; body: string };
    expect(payload.subject).toBe('Chapter Bulletin: November Bulletin');
    expect(payload.body).toContain(
      'https://test.indivisiblefairoaks.org/newsletters/november-bulletin'
    );
    expect(payload.body).toContain('PDF: https://example.org/issue.pdf');
  });

  it('refuses a broken internal link in the draft and sends nothing', async () => {
    const result = await sendCivicNewsletterTest({
      title: 'November Bulletin',
      dateLabel: 'November 2026',
      description: 'What we are doing this month.',
      body: BROKEN_BODY,
      slug: 'november-bulletin',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('Not sent');
    expect(result.error).toContain(DEAD_PATH);
    expect(result.error).toContain('the plan');
    expect(mockSendSelfTest).not.toHaveBeenCalled();
  });

  it('refuses a missing internal PDF and archive URL before a test send', async () => {
    const result = await sendCivicNewsletterTest({
      title: 'November Bulletin',
      dateLabel: 'November 2026',
      description: 'What we are doing this month.',
      pdfUrl: MISSING_PDF,
      archiveUrl: MISSING_ARCHIVE,
      slug: 'november-bulletin',
    });

    expect(result.success).toBe(false);
    expect(result.error).toContain('/uploads/deleted-issue.pdf');
    expect(result.error).toContain('/uploads/deleted-archive.pdf');
    expect(result.error).toContain('PDF');
    expect(result.error).toContain('Archive');
    expect(mockSendSelfTest).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: 'PDF',
      links: { pdfUrl: MISSING_PDF },
      path: '/uploads/deleted-issue.pdf',
    },
    {
      label: 'Archive',
      links: { archiveUrl: MISSING_ARCHIVE },
      path: '/uploads/deleted-archive.pdf',
    },
  ])(
    'refuses a missing internal $label URL on its own before a test send',
    async ({ label, links, path }) => {
      const result = await sendCivicNewsletterTest({
        title: 'November Bulletin',
        dateLabel: 'November 2026',
        description: 'What we are doing this month.',
        ...links,
        slug: 'november-bulletin',
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain(path);
      expect(result.error).toContain(label);
      expect(mockSendSelfTest).not.toHaveBeenCalled();
    }
  );

  it('sends the test only with the explicit override', async () => {
    const draft = {
      title: 'November Bulletin',
      dateLabel: 'November 2026',
      description: 'What we are doing this month.',
      body: BROKEN_BODY,
      slug: 'november-bulletin',
    };
    const refused = await sendCivicNewsletterTest(draft, { allowBrokenLinks: false });
    expect(refused.success).toBe(false);
    expect(mockSendSelfTest).not.toHaveBeenCalled();

    const result = await sendCivicNewsletterTest(draft, { allowBrokenLinks: true });

    expect(result).toEqual({ success: true, testRecipient: 'admin@example.org' });
    expect(mockSendSelfTest).toHaveBeenCalledTimes(1);
  });

  it('derives a slug when the draft has none and reports provider failures', async () => {
    mockSendSelfTest.mockResolvedValueOnce({ success: false, error: 'provider down' });

    const result = await sendCivicNewsletterTest({
      title: 'Café & Conversation',
      dateLabel: 'November 2026',
      description: 'Summary',
      slug: '   ',
    });

    expect(result).toEqual({ success: false, error: 'provider down' });
    const payload = mockSendSelfTest.mock.calls[0][0] as { body: string };
    expect(payload.body).toContain('/newsletters/cafe-conversation');
  });
});

describe('getCivicNewsletterAudience', () => {
  it('counts through the newsletter-confirmed audience gate', async () => {
    mockCount.mockResolvedValue({ count: 42, excludedCount: 3 });

    await expect(getCivicNewsletterAudience()).resolves.toEqual({
      count: 42,
      excludedCount: 3,
    });
    expect(mockCount).toHaveBeenCalledWith({ newsletterConfirmedOnly: true });
  });
});

describe('sendCivicNewsletterBroadcast', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockBlocked.mockReturnValue(null);
    mockStorageList.mockReset();
    mockStorageList.mockResolvedValue({ data: [], error: null });
    mockRequireAdmin.mockResolvedValue({
      adminClient: { from: mockFrom, storage: { from: () => ({ list: mockStorageList }) } },
    });
    mockMaybeSingle.mockResolvedValue({ data: newsletter, error: null });
    mockSendBroadcast.mockResolvedValue({
      success: true,
      recipientCount: 42,
      broadcastId: 'broadcast-1',
      warning: 'ledger delayed',
    });
  });

  it('refuses blank slugs and test builds', async () => {
    await expect(sendCivicNewsletterBroadcast('   ')).resolves.toEqual({
      success: false,
      error: 'Choose a bulletin before sending.',
    });

    mockBlocked.mockReturnValue({ success: false, error: 'Sending is disabled in test builds.' });
    await expect(sendCivicNewsletterBroadcast('november-bulletin')).resolves.toEqual({
      success: false,
      error: 'Sending is disabled in test builds.',
    });
    expect(mockFrom).not.toHaveBeenCalled();
  });

  it('reports a read failure and a missing bulletin', async () => {
    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: { message: 'db offline' } });
    await expect(sendCivicNewsletterBroadcast('november-bulletin')).resolves.toEqual({
      success: false,
      error: 'db offline',
    });

    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    await expect(sendCivicNewsletterBroadcast('november-bulletin')).resolves.toEqual({
      success: false,
      error: 'That bulletin no longer exists.',
    });
    expect(mockSendBroadcast).not.toHaveBeenCalled();
  });

  it('refuses to email an issue scheduled for the future', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...newsletter, published_at: '2099-01-01T00:00:00Z' },
      error: null,
    });

    const result = await sendCivicNewsletterBroadcast('november-bulletin');
    expect(result.success).toBe(false);
    expect(result.error).toMatch(/scheduled for a future date/i);
    expect(mockSendBroadcast).not.toHaveBeenCalled();
  });

  it('sends a published issue only to confirmed subscribers and records its source', async () => {
    const result = await sendCivicNewsletterBroadcast('november-bulletin');

    expect(result).toEqual({
      success: true,
      warning: 'ledger delayed',
      recipientCount: 42,
      broadcastId: 'broadcast-1',
    });
    expect(mockSendBroadcast).toHaveBeenCalledTimes(1);
    const payload = mockSendBroadcast.mock.calls[0][0] as {
      subject: string;
      body: string;
      newsletterConfirmedOnly: boolean;
      sourceNewsletterSlug: string;
    };
    expect(payload.subject).toBe('Chapter Bulletin: November Bulletin');
    expect(payload.body).toContain('The full issue.');
    expect(payload.body).toContain(
      'https://test.indivisiblefairoaks.org/newsletters/november-bulletin'
    );
    expect(payload.newsletterConfirmedOnly).toBe(true);
    expect(payload.sourceNewsletterSlug).toBe('november-bulletin');
  });

  it('refuses a broken body with the named destination and sends nothing', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...newsletter, body: BROKEN_BODY },
      error: null,
    });

    const result = await sendCivicNewsletterBroadcast('november-bulletin');

    expect(result.success).toBe(false);
    expect(result.error).toContain('Not sent');
    expect(result.error).toContain(DEAD_PATH);
    expect(result.error).toContain('the plan');
    expect(mockSendBroadcast).not.toHaveBeenCalled();
  });

  it('does not treat the bulletin slug as a content page', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        ...newsletter,
        body: '<p>Read <a href="/november-bulletin">this issue</a>.</p>',
      },
      error: null,
    });

    const result = await sendCivicNewsletterBroadcast('november-bulletin');

    expect(result.success).toBe(false);
    expect(result.error).toContain('/november-bulletin');
    expect(mockSendBroadcast).not.toHaveBeenCalled();
  });

  it('refuses a missing internal PDF and archive URL in the saved issue', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...newsletter, pdf_url: MISSING_PDF, archive_url: MISSING_ARCHIVE },
      error: null,
    });

    const result = await sendCivicNewsletterBroadcast('november-bulletin');

    expect(result.success).toBe(false);
    expect(result.error).toContain('/uploads/deleted-issue.pdf');
    expect(result.error).toContain('/uploads/deleted-archive.pdf');
    expect(mockSendBroadcast).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: 'PDF',
      links: { pdf_url: MISSING_PDF },
      path: '/uploads/deleted-issue.pdf',
    },
    {
      label: 'Archive',
      links: { archive_url: MISSING_ARCHIVE },
      path: '/uploads/deleted-archive.pdf',
    },
  ])(
    'refuses a missing internal $label URL on its own in the saved issue',
    async ({ label, links, path }) => {
      mockMaybeSingle.mockResolvedValueOnce({
        data: { ...newsletter, ...links },
        error: null,
      });

      const result = await sendCivicNewsletterBroadcast('november-bulletin');

      expect(result.success).toBe(false);
      expect(result.error).toContain(path);
      expect(result.error).toContain(label);
      expect(mockSendBroadcast).not.toHaveBeenCalled();
    }
  );

  it('sends only with the explicit override', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...newsletter, body: BROKEN_BODY },
      error: null,
    });

    const refused = await sendCivicNewsletterBroadcast('november-bulletin', {
      allowBrokenLinks: false,
    });
    expect(refused.success).toBe(false);
    expect(mockSendBroadcast).not.toHaveBeenCalled();

    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...newsletter, body: BROKEN_BODY },
      error: null,
    });

    const result = await sendCivicNewsletterBroadcast('november-bulletin', {
      allowBrokenLinks: true,
    });

    expect(result.success).toBe(true);
    expect(mockSendBroadcast).toHaveBeenCalledTimes(1);
  });

  it('sends a saved PDF-only bulletin whose body is null', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        ...newsletter,
        body: null,
        pdf_url: 'https://example.org/issue.pdf',
        archive_url: null,
      },
      error: null,
    });

    const result = await sendCivicNewsletterBroadcast('november-bulletin');

    expect(result.success).toBe(true);
    const payload = mockSendBroadcast.mock.calls[0][0] as { body: string };
    expect(payload.body).toContain('PDF: https://example.org/issue.pdf');
  });

  it('refuses a missing internal PDF stored in the media bucket', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...newsletter, pdf_url: STORAGE_PDF },
      error: null,
    });
    mockStorageList.mockResolvedValueOnce({ data: [], error: null });

    const result = await sendCivicNewsletterBroadcast('november-bulletin');

    expect(result.success).toBe(false);
    expect(result.error).toContain('/storage/v1/object/public/media/crm/deleted-issue.pdf');
    expect(result.error).toContain('PDF');
    expect(mockSendBroadcast).not.toHaveBeenCalled();
  });

  it('sends when the stored PDF exists', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...newsletter, pdf_url: STORAGE_PDF },
      error: null,
    });
    mockStorageList.mockResolvedValueOnce({
      data: [{ name: 'deleted-issue.pdf' }],
      error: null,
    });

    const result = await sendCivicNewsletterBroadcast('november-bulletin');

    expect(result.success).toBe(true);
    expect(mockSendBroadcast).toHaveBeenCalledTimes(1);
  });

  it('refuses to send when the storage check cannot run', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...newsletter, pdf_url: STORAGE_PDF },
      error: null,
    });
    mockStorageList.mockResolvedValueOnce({
      data: null,
      error: { message: 'storage down' },
    });

    const result = await sendCivicNewsletterBroadcast('november-bulletin');

    expect(result.success).toBe(false);
    expect(result.error).toContain('storage down');
    expect(mockSendBroadcast).not.toHaveBeenCalled();
  });

  it('allows a PDF that exists in the public tree', async () => {
    mockMaybeSingle.mockResolvedValueOnce({
      data: { ...newsletter, pdf_url: VALID_PUBLIC_FILE },
      error: null,
    });

    const result = await sendCivicNewsletterBroadcast('november-bulletin');

    expect(result.success).toBe(true);
    expect(mockSendBroadcast).toHaveBeenCalledTimes(1);
  });

  it('passes through a sender refusal and turns an unexpected sender fault into a result', async () => {
    mockSendBroadcast.mockResolvedValueOnce({
      success: false,
      error:
        'This bulletin already has an active or completed email campaign. Check the campaign log before sending it again.',
    });

    await expect(sendCivicNewsletterBroadcast('november-bulletin')).resolves.toEqual({
      success: false,
      error:
        'This bulletin already has an active or completed email campaign. Check the campaign log before sending it again.',
    });

    mockSendBroadcast.mockRejectedValueOnce(new Error('sender crashed'));
    await expect(sendCivicNewsletterBroadcast('november-bulletin')).resolves.toEqual({
      success: false,
      error: 'sender crashed',
    });
  });

  it('does not swallow an admin redirect or authentication fault', async () => {
    mockRequireAdmin.mockRejectedValueOnce(new Error('admin session expired'));
    await expect(sendCivicNewsletterBroadcast('november-bulletin')).rejects.toThrow(
      'admin session expired'
    );
  });
});
