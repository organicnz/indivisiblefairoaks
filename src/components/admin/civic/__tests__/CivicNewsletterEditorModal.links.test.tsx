// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CivicNewsletterEditorModal } from '@/components/admin/civic/CivicNewsletterEditorModal';
import { type CivicNewsletterRecord, saveCivicNewsletter } from '@/lib/actions/civic';
import { sendCivicNewsletterTest } from '@/lib/actions/civic-newsletter-broadcast';

/**
 * The bulletin's writes are gated by the same rule as a page.
 *
 * A bulletin's full issue is a block document rendered on the public issue
 * page, so a dead site link in it is a dead link for readers. Every save is
 * checked: a blank or past time publishes now, and a future time publishes
 * later with no author present. The test email is checked too, because it is
 * the copy the list will receive.
 */

const checkContentLinks = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));

vi.mock('@/lib/actions/civic', () => ({ saveCivicNewsletter: vi.fn() }));
vi.mock('@/lib/actions/civic-newsletter-broadcast', () => ({ sendCivicNewsletterTest: vi.fn() }));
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

describe('CivicNewsletterEditorModal link gate', () => {
  let container: HTMLDivElement;
  let root: Root;
  const saveNewsletter = vi.mocked(saveCivicNewsletter);
  const sendTest = vi.mocked(sendCivicNewsletterTest);

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    saveNewsletter.mockReset();
    saveNewsletter.mockResolvedValue({ success: true, data: newsletter });
    sendTest.mockReset();
    sendTest.mockResolvedValue({ success: true, testRecipient: 'admin@example.org' });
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

  const render = async (row: CivicNewsletterRecord = newsletter) => {
    await act(async () => {
      root.render(
        <CivicNewsletterEditorModal
          isOpen={true}
          onClose={vi.fn()}
          newsletter={row}
          onSaved={vi.fn()}
        />
      );
    });
  };

  const button = (label: string) =>
    Array.from(document.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === label
    ) as HTMLButtonElement | undefined;

  const submit = async () => {
    await act(async () => {
      document.querySelector('form')?.requestSubmit();
      await Promise.resolve();
    });
  };

  it('holds a live save, names the link, and writes on Save anyway', async () => {
    await render();

    await submit();

    expect(checkContentLinks).toHaveBeenCalledWith(BODY, '');
    expect(saveNewsletter).not.toHaveBeenCalled();
    const banner = document.querySelector('[data-testid="publish-link-warning"]');
    expect(banner?.textContent).toContain('/not-a-page');
    expect(banner?.textContent).toContain('the plan');
    expect(banner?.textContent).toContain('Not saved');

    await act(async () => {
      button('Save anyway')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(saveNewsletter).toHaveBeenCalledTimes(1);
    expect(saveNewsletter).toHaveBeenCalledWith(expect.anything(), { allowBrokenLinks: true });
    const payload = saveNewsletter.mock.calls[0]?.[0];
    expect(payload?.published_at).toBe('2026-07-01T00:00:00.000Z');
    expect(document.querySelector('[data-testid="publish-link-warning"]')).toBeNull();
  });

  it('checks a scheduled bulletin too, because it publishes unattended', async () => {
    await render({ ...newsletter, published_at: '2027-01-01T00:00:00Z' });

    await submit();

    expect(checkContentLinks).toHaveBeenCalledWith(BODY, '');
    expect(saveNewsletter).not.toHaveBeenCalled();
    const banner = document.querySelector('[data-testid="publish-link-warning"]');
    expect(banner?.textContent).toContain('/not-a-page');
    expect(banner?.textContent).toContain('Not saved');

    await act(async () => {
      button('Save anyway')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(saveNewsletter).toHaveBeenCalledTimes(1);
    expect(saveNewsletter).toHaveBeenCalledWith(expect.anything(), { allowBrokenLinks: true });
  });

  it('checks the test email and holds it until Send anyway', async () => {
    await render();

    await act(async () => {
      button('Send test')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(checkContentLinks).toHaveBeenCalledWith(BODY, '');
    expect(sendTest).not.toHaveBeenCalled();
    const banner = document.querySelector('[data-testid="publish-link-warning"]');
    expect(banner?.textContent).toContain('/not-a-page');
    expect(banner?.textContent).toContain('Not sent');
    expect(banner?.textContent).toContain('Send anyway');

    await act(async () => {
      button('Send anyway')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(sendTest).toHaveBeenCalledTimes(1);
    expect(sendTest).toHaveBeenCalledWith(expect.anything(), { allowBrokenLinks: true });
  });

  it('checks the PDF and archive fields with the body', async () => {
    checkContentLinks.mockResolvedValue({
      success: true,
      data: {
        broken: [{ href: PDF_URL, text: 'PDF', path: '/uploads/gone.pdf' }],
        checked: 1,
      },
    });
    await render({ ...newsletter, pdf_url: PDF_URL, archive_url: ARCHIVE_URL });

    await submit();

    expect(checkContentLinks).toHaveBeenCalledWith(BODY, '', [
      { url: PDF_URL, label: 'PDF' },
      { url: ARCHIVE_URL, label: 'Archive' },
    ]);
    const banner = document.querySelector('[data-testid="publish-link-warning"]');
    expect(banner?.textContent).toContain('/uploads/gone.pdf');
    expect(banner?.textContent).toContain('PDF');
    expect(saveNewsletter).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: 'PDF',
      row: { pdf_url: PDF_URL },
      expected: [{ url: PDF_URL, label: 'PDF' }],
    },
    {
      label: 'Archive',
      row: { archive_url: ARCHIVE_URL },
      expected: [{ url: ARCHIVE_URL, label: 'Archive' }],
    },
  ])('checks the $label field independently with the body', async ({ row, expected }) => {
    checkContentLinks.mockResolvedValue({
      success: true,
      data: { broken: [], checked: 1 },
    });
    await render({ ...newsletter, ...row });

    await submit();

    expect(checkContentLinks).toHaveBeenCalledWith(BODY, '', expected);
    expect(saveNewsletter).toHaveBeenCalledTimes(1);
  });

  it('runs one check and one save when the form is submitted twice', async () => {
    let resolveCheck: (value: unknown) => void = () => {};
    checkContentLinks.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCheck = resolve;
        })
    );
    await render();

    await submit();
    await submit();

    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(saveNewsletter).not.toHaveBeenCalled();

    await act(async () => {
      resolveCheck({ success: true, data: { broken: [], checked: 1 } });
    });

    expect(saveNewsletter).toHaveBeenCalledTimes(1);
  });

  it('gates the Cmd/Ctrl+Enter shortcut, not only the Save button', async () => {
    await render();

    await act(async () => {
      document.querySelector('form')?.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'Enter',
          metaKey: true,
          bubbles: true,
        })
      );
      await Promise.resolve();
    });

    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(saveNewsletter).not.toHaveBeenCalled();
  });
});
