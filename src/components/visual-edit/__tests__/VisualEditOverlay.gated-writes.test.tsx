// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { openSettingsVisual } from '@/lib/visual-edit-events';
import {
  body,
  byText,
  container,
  getContentBySlugForEdit,
  mount,
  pathname,
  rendered,
  renderPage,
  saveContent,
  setContentStatus,
  withPage,
} from './VisualEditOverlay.harness';
import { type OverlayMediaSelection, overlayMocks } from './VisualEditOverlay.mocks';

vi.mock('@/lib/actions/content', async () => {
  const { overlayMocks } = await import('./VisualEditOverlay.mocks');
  return overlayMocks.content;
});
vi.mock('@/lib/actions/crm', async () => {
  const { overlayMocks } = await import('./VisualEditOverlay.mocks');
  return overlayMocks.crm;
});
const checkContentLinks = vi.hoisted(() => vi.fn());
vi.mock('@/lib/actions/content-links', () => ({ checkContentLinks }));
vi.mock('../CRMPanel', () => ({ CRMPanel: () => null }));
vi.mock('@/lib/actions/visual', async () => {
  const { overlayMocks } = await import('./VisualEditOverlay.mocks');
  return overlayMocks.visual;
});
vi.mock('sonner', async () => {
  const { overlayMocks } = await import('./VisualEditOverlay.mocks');
  return { toast: overlayMocks.toast };
});
vi.mock('@/components/layout/useEditContext', () => ({
  useEditContext: () => overlayMocks.editContext,
}));
vi.mock('@/components/admin/crm/composer/CRMMediaLibraryModal', () => ({
  CRMMediaLibraryModal: (props: {
    isOpen: boolean;
    onSelectMedia: (media: OverlayMediaSelection) => void | Promise<void>;
  }) => {
    if (props.isOpen) overlayMocks.mediaLibrary.onSelectMedia = props.onSelectMedia;
    return null;
  },
}));
vi.mock('next/navigation', () => ({
  useRouter: () => overlayMocks.router,
  usePathname: () => overlayMocks.pathname.value,
}));
vi.mock('@/components/layout/visual-edit-store', () => ({
  registerVisualEditExitGuard: vi.fn(),
  useVisualEditMode: () => ({
    enabled: overlayMocks.visualMode.enabled,
    toggle: () => {
      overlayMocks.visualMode.enabled = !overlayMocks.visualMode.enabled;
    },
  }),
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

function pageRow(status: 'publish' | 'draft', pageBody: string) {
  return {
    id: 7,
    title: 'About Us',
    slug: 'about',
    excerpt: null,
    type: 'page',
    status,
    body: pageBody,
    featured_image: null,
    metadata: {},
    updated_at: '2026-10-09T00:00:00Z',
    published_at: status === 'publish' ? '2026-10-09T00:00:00Z' : null,
  };
}

async function pressSave() {
  await act(async () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

describe('VisualEditOverlay — gated write execution', () => {
  beforeEach(() => {
    checkContentLinks.mockReset();
    checkContentLinks.mockResolvedValue({ success: true, data: { broken: [], checked: 0 } });
  });

  it('runs one Connect check and writes once when Connect is pressed twice', async () => {
    pathname.value = '/community-kitchen-2026';
    renderPage('<p>Read <a href="/missing">the plan</a>.</p>');
    getContentBySlugForEdit.mockResolvedValue(null);
    const pending = deferred<unknown>();
    checkContentLinks.mockReturnValueOnce(pending.promise);
    await mount();

    const connect = byText('Connect to Supabase');
    expect(connect).toBeDefined();
    await act(async () => {
      connect?.click();
    });
    await act(async () => {
      connect?.click();
    });

    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(saveContent).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve({ success: true, data: { broken: [], checked: 1 } });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(saveContent).toHaveBeenCalledTimes(1);
    expect(saveContent).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'publish' }),
      undefined
    );
  });

  it('runs one publication check and writes once when the status toggle is pressed twice', async () => {
    renderPage(rendered);
    getContentBySlugForEdit.mockResolvedValue(pageRow('draft', body));
    setContentStatus.mockResolvedValue({
      success: true,
      data: {
        id: 7,
        publishedAt: '2026-10-10T18:00:00.000Z',
        updatedAt: '2026-10-10T18:00:01.000Z',
      },
    });
    const pending = deferred<unknown>();
    checkContentLinks.mockReturnValueOnce(pending.promise);
    await mount();

    const statusButton = container.querySelector<HTMLButtonElement>(
      'button[title="Click to toggle between Published and Draft"]'
    );
    expect(statusButton).not.toBeNull();
    await act(async () => {
      statusButton?.click();
    });
    await act(async () => {
      statusButton?.click();
    });

    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(setContentStatus).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve({ success: true, data: { broken: [], checked: 1 } });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(setContentStatus).toHaveBeenCalledTimes(1);
    expect(setContentStatus).toHaveBeenCalledWith(7, 'publish', undefined);
  });

  it('runs one page-settings check and saves once when the form is submitted twice', async () => {
    await withPage();
    const pending = deferred<unknown>();
    checkContentLinks.mockReturnValueOnce(pending.promise);

    await act(async () => {
      openSettingsVisual();
    });
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const form = dialog?.querySelector('form');
    expect(form).not.toBeNull();
    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(saveContent).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve({ success: true, data: { broken: [], checked: 0 } });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(saveContent).toHaveBeenCalledTimes(1);
  });

  it('saves page settings immediately without a link check when the page stays a draft', async () => {
    renderPage(rendered);
    getContentBySlugForEdit.mockResolvedValue(pageRow('draft', body));
    await mount();

    await act(async () => {
      openSettingsVisual();
    });
    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    const form = dialog?.querySelector('form');
    expect(form).not.toBeNull();
    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(checkContentLinks).not.toHaveBeenCalled();
    expect(saveContent).toHaveBeenCalledTimes(1);
  });

  it('saves a draft with Cmd+S without a link check', async () => {
    renderPage(rendered);
    getContentBySlugForEdit.mockResolvedValue(pageRow('draft', body));
    await mount();

    await pressSave();

    expect(checkContentLinks).not.toHaveBeenCalled();
    expect(saveContent).toHaveBeenCalledTimes(1);
    expect(saveContent).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'draft' }),
      undefined
    );
  });

  it('checks links before saving a published page with Cmd+S', async () => {
    renderPage(rendered);
    getContentBySlugForEdit.mockResolvedValue(pageRow('publish', body));
    await mount();

    await pressSave();

    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(saveContent).toHaveBeenCalledTimes(1);
    expect(saveContent).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'publish' }),
      undefined
    );
  });

  it('holds a published save on a dead link, runs one check for a double press, and writes only through Save anyway', async () => {
    const deadBody = '<p>Read <a href="/missing">the plan</a>.</p>';
    renderPage(deadBody);
    getContentBySlugForEdit.mockResolvedValue(pageRow('publish', deadBody));
    const pending = deferred<unknown>();
    checkContentLinks.mockReturnValueOnce(pending.promise);
    await mount();

    await pressSave();
    await pressSave();

    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(saveContent).not.toHaveBeenCalled();

    await act(async () => {
      pending.resolve({
        success: true,
        data: {
          broken: [{ href: '/missing', text: 'the plan', path: '/missing' }],
          checked: 1,
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(saveContent).not.toHaveBeenCalled();
    const banner = container.querySelector<HTMLElement>('[data-testid="publish-link-warning"]');
    expect(banner?.textContent).toContain('/missing');
    const saveAnyway = Array.from(banner?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Save anyway'
    );
    expect(saveAnyway).toBeDefined();
    await act(async () => {
      saveAnyway?.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(saveContent).toHaveBeenCalledWith(expect.objectContaining({ status: 'publish' }), {
      allowBrokenLinks: true,
    });
  });
});
