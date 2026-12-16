// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  openRevisionsVisual,
  openSettingsVisual,
  VISUAL_EDIT_EVENTS,
} from '@/lib/visual-edit-events';
import {
  body,
  byText,
  changeComposerCopy,
  container,
  dirtyThePage,
  getContentBySlugForEdit,
  getContentRevisions,
  mount,
  openComposerOnFirstBlock,
  pathname,
  rendered,
  renderPage,
  restoreContentRevision,
  saveContent,
  setContentStatus,
  toast,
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

describe('VisualEditOverlay — page settings and publication', () => {
  beforeEach(() => {
    checkContentLinks.mockReset();
    checkContentLinks.mockResolvedValue({ success: true, data: { broken: [], checked: 0 } });
  });

  it('refuses page settings and revisions while an inline text edit is open', async () => {
    await withPage();
    const paragraph = document.querySelector<HTMLElement>('[data-visual-edit-root] p');
    expect(paragraph).not.toBeNull();
    await act(async () => {
      paragraph?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });
    expect(container.querySelector('[data-inline-toolbar="true"]')).not.toBeNull();

    await act(async () => {
      openSettingsVisual();
    });
    expect(toast.info).toHaveBeenCalledWith(
      'Save or cancel the inline text edit before opening page settings.'
    );
    expect(document.body.textContent).not.toContain('Page Settings & Metadata');

    await act(async () => {
      openRevisionsVisual();
      await Promise.resolve();
    });
    expect(toast.info).toHaveBeenCalledWith(
      'Save or cancel the inline text edit before viewing revisions.'
    );
    expect(getContentRevisions).not.toHaveBeenCalled();
  });

  it('refuses page settings and revisions while the composer owns an open draft', async () => {
    await withPage();
    await openComposerOnFirstBlock();

    await act(async () => {
      openSettingsVisual();
    });
    expect(toast.info).toHaveBeenCalledWith('Close the composer before opening page settings.');
    expect(document.body.textContent).not.toContain('Page Settings & Metadata');

    // Section overlay controls name and disable the composer-owned session
    // through the same shared refusal copy.
    const moveHandle = container.querySelector<HTMLButtonElement>(
      'button[title="Close the composer to move blocks"]'
    );
    expect(moveHandle).not.toBeNull();
    expect(moveHandle?.disabled).toBe(true);
    const selectChip = container.querySelector<HTMLButtonElement>(
      'button[title="Close the composer to change the block selection"]'
    );
    expect(selectChip).not.toBeNull();
    expect(selectChip?.disabled).toBe(true);

    await act(async () => {
      openRevisionsVisual();
      await Promise.resolve();
    });
    expect(toast.info).toHaveBeenCalledWith('Close the composer before viewing revisions.');
    expect(getContentRevisions).not.toHaveBeenCalled();
  });

  it('disables page snapshot import with the session blocker title while inline editing', async () => {
    await withPage();
    await act(async () => {
      openSettingsVisual();
    });
    const importButton = () =>
      Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((button) =>
        button.textContent?.includes('Import JSON')
      );
    expect(importButton()?.disabled).toBe(false);

    const paragraph = document.querySelector<HTMLElement>('[data-visual-edit-root] p');
    expect(paragraph).not.toBeNull();
    await act(async () => {
      paragraph?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    });

    expect(importButton()?.disabled).toBe(true);
    expect(importButton()?.title).toBe(
      'Save or cancel the inline text edit before importing a page snapshot'
    );
  });

  it('disables page snapshot import with the composer blocker title while the composer owns the draft', async () => {
    await withPage();
    await act(async () => {
      openSettingsVisual();
    });
    await openComposerOnFirstBlock();

    const importButton = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      (button) => button.textContent?.includes('Import JSON')
    );
    expect(importButton?.disabled).toBe(true);
    expect(importButton?.title).toBe('Close the composer before importing a page snapshot');
  });

  it('saves the current block document through Page Settings, not the stale row body', async () => {
    await withPage();

    // Apply a real unsaved paragraph edit, then open the settings modal. The
    // modal writes the whole row, so its body must come from these blocks rather
    // than from the body loaded before the edit.
    await openComposerOnFirstBlock();
    await changeComposerCopy('Fresh intro copy.');
    await act(async () => {
      byText('Save Block')?.click();
    });

    await act(async () => {
      openSettingsVisual();
    });

    const dialog = document.querySelector('[role="dialog"]');
    const form = dialog?.querySelector('form');
    expect(form).not.toBeNull();

    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    const payload = saveContent.mock.calls.at(-1)?.[0] as { body?: string } | undefined;
    expect(payload?.body).toContain('Fresh intro copy.');
    expect(payload?.body).not.toContain('Intro copy.');
  });

  it('checks internal links before page settings publish a page that has no row', async () => {
    pathname.value = '/community-kitchen-2026';
    renderPage('<p>Read <a href="/e2e-missing-plan">the plan</a>.</p>');
    getContentBySlugForEdit.mockResolvedValue(null);
    checkContentLinks.mockResolvedValue({
      success: true,
      data: {
        broken: [{ href: '/e2e-missing-plan', text: 'the plan', path: '/e2e-missing-plan' }],
        checked: 1,
      },
    });
    await mount();

    await act(async () => {
      openSettingsVisual();
    });

    const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
    expect(dialog).not.toBeNull();
    const published = Array.from(dialog?.querySelectorAll<HTMLButtonElement>('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Published'
    );
    expect(published).toBeDefined();
    await act(async () => {
      published?.click();
    });

    const form = dialog?.querySelector('form');
    expect(form).not.toBeNull();
    await act(async () => {
      form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    // The dialog creates the row on save, and this save publishes it. The
    // shared policy checks the document before that first live write.
    expect(checkContentLinks).toHaveBeenCalledWith(
      expect.stringContaining('/e2e-missing-plan'),
      'community-kitchen-2026'
    );
    expect(saveContent).not.toHaveBeenCalled();
    const banner = container.querySelector<HTMLElement>('[data-testid="publish-link-warning"]');
    expect(banner?.textContent).toContain('/e2e-missing-plan');

    const publishAnyway = Array.from(banner?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Publish anyway'
    );
    expect(publishAnyway).toBeDefined();
    await act(async () => {
      publishAnyway?.click();
    });

    expect(saveContent).toHaveBeenCalledWith(expect.objectContaining({ status: 'publish' }), {
      allowBrokenLinks: true,
    });
  });

  it('blocks restoring a revision while the page has unsaved edits', async () => {
    await withPage();
    getContentRevisions.mockResolvedValue({
      success: true,
      data: {
        revisions: [
          {
            id: 501,
            title: 'Older snapshot',
            created_at: '2026-10-01T00:00:00Z',
            type: 'page',
            status: 'publish',
          },
        ],
        revisionsTruncated: false,
      },
    });

    await dirtyThePage();

    await act(async () => {
      openRevisionsVisual();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog?.textContent).toContain('Save or undo the current page changes');
    const restore = dialog?.querySelector<HTMLButtonElement>('button[aria-label="Restore"]');
    expect(restore?.disabled).toBe(true);

    await act(async () => {
      restore?.click();
    });
    expect(restoreContentRevision).not.toHaveBeenCalled();
  });

  it('publishes a draft with a dead link only through Publish anyway', async () => {
    const deadBody = '<p>Read <a href="/e2e-missing-plan">the plan</a>.</p>';
    renderPage(deadBody);
    getContentBySlugForEdit.mockResolvedValue({
      id: 7,
      title: 'About Us',
      slug: 'about',
      excerpt: null,
      type: 'page',
      status: 'draft',
      body: deadBody,
      featured_image: null,
      metadata: {},
      updated_at: '2026-10-09T00:00:00Z',
      published_at: null,
    });
    checkContentLinks.mockResolvedValue({
      success: true,
      data: {
        broken: [{ href: '/e2e-missing-plan', text: 'the plan', path: '/e2e-missing-plan' }],
        checked: 1,
      },
    });
    setContentStatus.mockResolvedValue({
      success: true,
      data: {
        id: 7,
        publishedAt: '2026-10-10T18:00:00.000Z',
        updatedAt: '2026-10-10T18:00:01.000Z',
      },
    });
    await mount();

    const statusButton = container.querySelector<HTMLButtonElement>(
      'button[title="Click to toggle between Published and Draft"]'
    );
    expect(statusButton).not.toBeNull();
    await act(async () => {
      statusButton?.click();
    });

    expect(setContentStatus).not.toHaveBeenCalled();
    const banner = container.querySelector<HTMLElement>('[data-testid="publish-link-warning"]');
    expect(banner?.textContent).toContain('/e2e-missing-plan');

    const publishAnyway = Array.from(banner?.querySelectorAll('button') ?? []).find(
      (button) => button.textContent?.trim() === 'Publish anyway'
    );
    expect(publishAnyway).toBeDefined();
    await act(async () => {
      publishAnyway?.click();
    });

    expect(setContentStatus).toHaveBeenCalledWith(7, 'publish', { allowBrokenLinks: true });
  });

  it('keeps the server publication date and version after a status toggle', async () => {
    const publishedAt = '2026-10-10T18:00:00.000Z';
    const toggledUpdatedAt = '2026-10-10T18:00:01.000Z';
    renderPage(rendered);
    getContentBySlugForEdit.mockResolvedValue({
      id: 7,
      title: 'About Us',
      slug: 'about',
      excerpt: null,
      type: 'page',
      status: 'draft',
      body,
      featured_image: null,
      metadata: {},
      updated_at: '2026-10-09T00:00:00Z',
      published_at: null,
    });
    setContentStatus.mockResolvedValue({
      success: true,
      data: { id: 7, publishedAt, updatedAt: toggledUpdatedAt },
    });
    await mount();

    const statusButton = container.querySelector<HTMLButtonElement>(
      'button[title="Click to toggle between Published and Draft"]'
    );
    expect(statusButton).not.toBeNull();
    await act(async () => {
      statusButton?.click();
    });

    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(VISUAL_EDIT_EVENTS.deleteSection, { detail: { blockIndex: 0 } })
      );
    });

    const payload = saveContent.mock.calls.at(-1)?.[0] as
      | { publishedAt?: string; expectedUpdatedAt?: string | null }
      | undefined;
    expect(payload?.publishedAt).toBe(publishedAt);
    expect(payload?.expectedUpdatedAt).toBe(toggledUpdatedAt);
  });

  it('saves the unsaved body with the new status instead of a status-only write', async () => {
    /*
     * A status-only write would change the row while the page still holds
     * unsaved edits; the refresh that follows would replace the rendered body
     * with the server's older one. The body and status have to land in the same
     * write, as they do in the content editor.
     */
    await withPage();
    await dirtyThePage();

    const statusButton = container.querySelector<HTMLButtonElement>(
      'button[title="Click to toggle between Published and Draft"]'
    );
    expect(statusButton).not.toBeNull();
    await act(async () => {
      statusButton?.click();
    });

    expect(setContentStatus).not.toHaveBeenCalled();
    const payload = saveContent.mock.calls.at(-1)?.[0] as
      | { status?: string; body?: string; expectedUpdatedAt?: string }
      | undefined;
    expect(payload?.status).toBe('draft');
    expect(payload?.body).toContain('Intro copy.');
    expect(payload?.expectedUpdatedAt).toBe('2026-10-10T00:00:00Z');
  });

  it('displays the live SERP and social card preview in page settings and allows toggling tabs', async () => {
    await withPage();

    await act(async () => {
      openSettingsVisual();
    });

    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog).not.toBeNull();
    expect(dialog?.textContent).toContain('Search & Social Preview');
    expect(dialog?.textContent).toContain('Google SERP');
    expect(dialog?.textContent).toContain('indivisiblefairoaks.org');

    const socialTabBtn = dialog?.querySelector<HTMLButtonElement>(
      'button[aria-label="Preview social share card"]'
    );
    expect(socialTabBtn).not.toBeNull();

    await act(async () => {
      socialTabBtn?.click();
    });

    expect(dialog?.textContent).toContain(
      'Grassroots action, community advocacy, and voter empowerment.'
    );

    const serpTabBtn = dialog?.querySelector<HTMLButtonElement>(
      'button[aria-label="Preview Google search snippet"]'
    );
    expect(serpTabBtn).not.toBeNull();

    await act(async () => {
      serpTabBtn?.click();
    });

    expect(dialog?.textContent).toContain('Google SERP');
  });
});
