// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewsletterBroadcastDialog } from '@/components/admin/news/NewsletterBroadcastDialog';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';

/**
 * The subscriber send is the last place a dead link can be stopped.
 *
 * A broadcast cannot be edited after it leaves, so the dialog runs the shared
 * internal-link check on the saved issue before the send action. A missing page
 * holds the send and names it; **Send anyway** is the one override. These tests
 * pin both branches without touching the send action's own audience rules.
 */

const checkContentLinks = vi.hoisted(() => vi.fn());
const getAudience = vi.hoisted(() => vi.fn());
const sendBroadcast = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('@/lib/actions/civic-newsletter-broadcast', () => ({
  getCivicNewsletterAudience: getAudience,
  sendCivicNewsletterBroadcast: sendBroadcast,
}));
vi.mock('@/lib/actions/content-links', () => ({ checkContentLinks }));
vi.mock('sonner', () => ({ toast }));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const BODY = '<p>Read <a href="/not-a-page">the plan</a>.</p>';
const BROKEN = { href: '/not-a-page', text: 'the plan', path: '/not-a-page' };
const PDF_URL = 'https://indivisiblefairoaks.org/uploads/gone.pdf';
const ARCHIVE_URL = 'https://indivisiblefairoaks.org/uploads/gone-archive.pdf';

const newsletter: CivicNewsletterRecord = {
  slug: 'summer-bulletin',
  title: 'Summer Bulletin',
  date_label: 'July 2026',
  description: 'Summer organizing update.',
  body: BODY,
  pdf_url: null,
  archive_url: null,
  topics: ['Election Defense'],
  sort_order: 10,
  published_at: '2026-07-01T00:00:00Z',
};

describe('NewsletterBroadcastDialog link gate', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    getAudience.mockReset();
    getAudience.mockResolvedValue({ count: 12, excludedCount: 0 });
    sendBroadcast.mockReset();
    sendBroadcast.mockResolvedValue({ success: true, recipientCount: 12 });
    checkContentLinks.mockReset();
    checkContentLinks.mockResolvedValue({
      success: true,
      data: { broken: [BROKEN], checked: 1 },
    });
    toast.success.mockReset();
    toast.error.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = async (record: CivicNewsletterRecord = newsletter) => {
    await act(async () => {
      root.render(
        <NewsletterBroadcastDialog newsletter={record} open={true} onOpenChange={vi.fn()} />
      );
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  const button = (label: string) =>
    Array.from(document.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === label
    ) as HTMLButtonElement | undefined;

  const click = async (label: string) => {
    await act(async () => {
      button(label)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  it('holds the subscriber send, names the link, and sends on Send anyway', async () => {
    await render();

    await click('Send to subscribers');
    await click('Confirm & send');

    expect(checkContentLinks).toHaveBeenCalledWith(BODY, '');
    expect(sendBroadcast).not.toHaveBeenCalled();
    const banner = document.querySelector('[data-testid="publish-link-warning"]');
    expect(banner?.textContent).toContain('/not-a-page');
    expect(banner?.textContent).toContain('the plan');
    expect(banner?.textContent).toContain('Not sent');
    expect(banner?.textContent).toContain('Send anyway');

    await click('Send anyway');

    expect(sendBroadcast).toHaveBeenCalledTimes(1);
    expect(sendBroadcast).toHaveBeenCalledWith('summer-bulletin', { allowBrokenLinks: true });
  });

  it('checks the saved PDF field and names it', async () => {
    checkContentLinks.mockResolvedValue({
      success: true,
      data: {
        broken: [{ href: PDF_URL, text: 'PDF', path: '/uploads/gone.pdf' }],
        checked: 1,
      },
    });
    await render({ ...newsletter, pdf_url: PDF_URL });

    await click('Send to subscribers');
    await click('Confirm & send');

    expect(checkContentLinks).toHaveBeenCalledWith(BODY, '', [{ url: PDF_URL, label: 'PDF' }]);
    const banner = document.querySelector('[data-testid="publish-link-warning"]');
    expect(banner?.textContent).toContain('/uploads/gone.pdf');
    expect(banner?.textContent).toContain('PDF');
    expect(sendBroadcast).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: 'Archive',
      row: { archive_url: ARCHIVE_URL },
      expected: [{ url: ARCHIVE_URL, label: 'Archive' }],
    },
    {
      label: 'PDF and Archive',
      row: { pdf_url: PDF_URL, archive_url: ARCHIVE_URL },
      expected: [
        { url: PDF_URL, label: 'PDF' },
        { url: ARCHIVE_URL, label: 'Archive' },
      ],
    },
  ])('checks the $label field(s) in bulletin order', async ({ row, expected }) => {
    checkContentLinks.mockResolvedValue({
      success: true,
      data: { broken: [], checked: 1 },
    });
    await render({ ...newsletter, ...row });

    await click('Send to subscribers');
    await click('Confirm & send');

    expect(checkContentLinks).toHaveBeenCalledWith(BODY, '', expected);
    expect(sendBroadcast).toHaveBeenCalledTimes(1);
  });

  it('does not carry an in-flight check from one bulletin to the next', async () => {
    let resolveCheck: (value: unknown) => void = () => {};
    checkContentLinks.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCheck = resolve;
        })
    );
    await render();

    await click('Send to subscribers');
    await click('Confirm & send');
    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(sendBroadcast).not.toHaveBeenCalled();

    // The manager opens another bulletin before the first lookup returns.
    await render({
      ...newsletter,
      slug: 'fall-bulletin',
      title: 'Fall Bulletin',
      body: '<p>A clean issue.</p>',
    });

    await act(async () => {
      resolveCheck({ success: true, data: { broken: [BROKEN], checked: 1 } });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(document.querySelector('[data-testid="publish-link-warning"]')).toBeNull();
    expect(sendBroadcast).not.toHaveBeenCalled();
  });

  it('sends at once when every link resolves', async () => {
    checkContentLinks.mockResolvedValue({
      success: true,
      data: { broken: [], checked: 1 },
    });
    await render();

    await click('Send to subscribers');
    await click('Confirm & send');

    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(sendBroadcast).toHaveBeenCalledWith('summer-bulletin', {
      allowBrokenLinks: false,
    });
    expect(document.querySelector('[data-testid="publish-link-warning"]')).toBeNull();
  });
});
