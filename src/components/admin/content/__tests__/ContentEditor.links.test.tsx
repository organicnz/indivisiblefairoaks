// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentEditor } from '@/components/admin/content/ContentEditor';

/**
 * Publishing checks that its links go somewhere.
 *
 * A root-relative href is kept by the sanitizer whatever it says, so a body can
 * link to a page that was renamed, deleted or never published and still save
 * cleanly. The reader gets the soft 404 and the author never hears about it.
 *
 * These pin the gate's contract: publish and a manual save of a live page ask
 * the rule first, a broken link stops the write and names the destination,
 * **Publish anyway** reaches the same guarded publish path, a check that cannot
 * run does not block the write and says so, and taking a page down never checks
 * anything.
 */

const saveContent = vi.hoisted(() => vi.fn());
const setContentStatus = vi.hoisted(() => vi.fn());
const deleteContent = vi.hoisted(() => vi.fn());
const duplicateContent = vi.hoisted(() => vi.fn());
const getContentRevisions = vi.hoisted(() => vi.fn());
const restoreContentRevision = vi.hoisted(() => vi.fn());
const uploadContentImage = vi.hoisted(() => vi.fn());
const deleteContentImage = vi.hoisted(() => vi.fn());
const checkContentLinks = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock('@/lib/actions/content', () => ({
  saveContent,
  setContentStatus,
  deleteContent,
  duplicateContent,
  getContentRevisions,
  restoreContentRevision,
  uploadContentImage,
  deleteContentImage,
}));
vi.mock('@/lib/actions/content-links', () => ({ checkContentLinks }));
vi.mock('sonner', () => ({ toast }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), push: vi.fn() }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('Publishing checks internal links first', () => {
  let container: HTMLDivElement;
  let root: Root;

  const body = '<p>Read <a href="/not-a-page">the plan</a>.</p>';
  const initial = {
    id: 12,
    slug: 'meeting-notes',
    title: 'Meeting notes',
    body,
    excerpt: '',
    type: 'post',
    status: 'draft' as const,
    featuredImage: '',
    publishedAt: null as string | null,
  };
  const brokenLink = { href: '/not-a-page', text: 'the plan', path: '/not-a-page' };

  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    for (const mock of [
      saveContent,
      setContentStatus,
      deleteContent,
      duplicateContent,
      getContentRevisions,
      restoreContentRevision,
      uploadContentImage,
      deleteContentImage,
      checkContentLinks,
    ]) {
      mock.mockReset();
    }
    saveContent.mockResolvedValue({ success: true, data: { id: 12 }, status: 'publish' });
    setContentStatus.mockResolvedValue({ success: true, data: { id: 12 } });
    checkContentLinks.mockResolvedValue({
      success: true,
      data: { broken: [brokenLink], checked: 1 },
    });
    toast.error.mockReset();
    toast.success.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const render = (overrides: Record<string, unknown> = {}) => {
    act(() => {
      root.render(
        <ContentEditor
          initial={{ ...initial, ...overrides } as typeof initial}
          siteHost="indivisiblefairoaks.org"
        />
      );
    });
  };

  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === label
    ) as HTMLButtonElement | undefined;

  const click = (element: HTMLElement) => {
    act(() => {
      element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
  };

  const titleInput = () => container.querySelector('input[type="text"]') as HTMLInputElement;

  const typeTitle = (value: string) => {
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        'value'
      )?.set;
      setter?.call(titleInput(), value);
      titleInput().dispatchEvent(new Event('input', { bubbles: true }));
    });
  };

  it('stops a publish and names the page that is missing', async () => {
    render();

    await act(async () => {
      const publish = button('Publish');
      expect(publish).toBeDefined();
      if (publish) click(publish);
    });

    expect(checkContentLinks).toHaveBeenCalledWith(body, 'meeting-notes');
    // Nothing was written: the publish is refused until the author decides.
    expect(saveContent).not.toHaveBeenCalled();
    expect(setContentStatus).not.toHaveBeenCalled();

    const warning = container.querySelector('[data-testid="publish-link-warning"]');
    expect(warning?.textContent).toContain('/not-a-page');
    expect(warning?.textContent).toContain('the plan');
    expect(warning?.getAttribute('role')).toBe('alert');
    // No dismiss: it would resume autosave and write what the banner refused.
    expect(button('Dismiss')).toBeUndefined();
  });

  it('publishes when the author chooses Publish anyway', async () => {
    render();

    await act(async () => {
      const publish = button('Publish');
      if (publish) click(publish);
    });
    const anyway = button('Publish anyway');
    expect(anyway).toBeDefined();

    await act(async () => {
      if (anyway) click(anyway);
    });

    // The same guarded path as the button: clean document, narrow status write,
    // with the one explicit override the banner offered.
    expect(setContentStatus).toHaveBeenCalledWith(12, 'publish', { allowBrokenLinks: true });
    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(container.querySelector('[data-testid="publish-link-warning"]')).toBeNull();
  });

  it('publishes when every checked link resolves', async () => {
    checkContentLinks.mockResolvedValue({ success: true, data: { broken: [], checked: 2 } });
    render();

    await act(async () => {
      const publish = button('Publish');
      if (publish) click(publish);
    });

    expect(setContentStatus).toHaveBeenCalledWith(12, 'publish', undefined);
    expect(container.querySelector('[data-testid="publish-link-warning"]')).toBeNull();
  });

  it('publishes anyway, and says so, when the check cannot run', async () => {
    checkContentLinks.mockResolvedValue({ success: false, error: 'Could not check links: boom' });
    render();

    await act(async () => {
      const publish = button('Publish');
      if (publish) click(publish);
    });

    // Fail open: a broken *check* must not stop the author taking a page live.
    expect(setContentStatus).toHaveBeenCalledWith(12, 'publish', undefined);
    const messages = toast.error.mock.calls.map((call) => String(call[0]));
    expect(messages.join(' ')).toContain('Writing without the link check');
  });

  it('checks a manual save of a page that is already live', async () => {
    render({ status: 'publish' });

    const save = button('Save');
    expect(save).toBeDefined();
    await act(async () => {
      if (save) click(save);
    });

    // A published page is live on every write, not only on the transition.
    expect(checkContentLinks).toHaveBeenCalledWith(body, 'meeting-notes');
    expect(saveContent).not.toHaveBeenCalled();
    const warning = container.querySelector('[data-testid="publish-link-warning"]');
    expect(warning?.textContent).toContain('Not saved');

    const anyway = button('Save anyway');
    expect(anyway).toBeDefined();
    await act(async () => {
      if (anyway) click(anyway);
    });
    expect(saveContent).toHaveBeenCalledTimes(1);
    expect(saveContent).toHaveBeenCalledWith(expect.objectContaining({ status: 'publish' }), {
      allowBrokenLinks: true,
    });
    const payload = (saveContent.mock.calls[0]?.[0] ?? {}) as Record<string, unknown>;
    expect(payload.status).toBe('publish');
  });

  it('does not check a draft when it is only saved', async () => {
    render();

    const save = button('Save');
    expect(save).toBeDefined();
    await act(async () => {
      if (save) click(save);
    });

    expect(checkContentLinks).not.toHaveBeenCalled();
  });

  it('holds autosave while the banner is up, so it cannot write behind it', async () => {
    render({ status: 'publish' });

    // A dirty document schedules the idle write. The Save gate stops the
    // manual write; the idle timer must not then store the same body while the
    // banner says "Not saved".
    typeTitle('Meeting notes — revised');
    await act(async () => {
      const save = button('Save');
      if (save) click(save);
    });
    expect(saveContent).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(5000);
    });

    expect(saveContent).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="publish-link-warning"]')).not.toBeNull();
  });

  it('gates Cmd/Ctrl+S, not only the Save button', async () => {
    render({ status: 'publish' });
    typeTitle('Meeting notes — revised');

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: 's', metaKey: true, bubbles: true })
      );
    });

    expect(checkContentLinks).toHaveBeenCalledTimes(1);
    expect(saveContent).not.toHaveBeenCalled();
  });

  it('runs one check and one write when Publish is pressed twice', async () => {
    let resolveCheck: (value: unknown) => void = () => {};
    checkContentLinks.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCheck = resolve;
        })
    );
    render();

    const publish = button('Publish');
    await act(async () => {
      if (publish) click(publish);
    });
    await act(async () => {
      if (publish) click(publish);
    });
    expect(checkContentLinks).toHaveBeenCalledTimes(1);

    resolveCheck({ success: true, data: { broken: [], checked: 1 } });
    await act(async () => {});
    expect(setContentStatus).toHaveBeenCalledTimes(1);
  });

  it('never checks links when taking a page down', async () => {
    render({ status: 'publish' });

    const status = container.querySelector('select') as HTMLSelectElement;
    expect(status).toBeDefined();
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLSelectElement.prototype,
        'value'
      )?.set;
      setter?.call(status, 'draft');
      status.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(checkContentLinks).not.toHaveBeenCalled();
    expect(setContentStatus).toHaveBeenCalledWith(12, 'draft', undefined);
  });
});
