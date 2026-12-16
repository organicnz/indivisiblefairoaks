// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CivicNewsletterManager } from '@/components/admin/civic/CivicNewsletterManager';
import { LONG_BULLETIN_SUMMARY } from '@/lib/__tests__/fixtures/newsletter-summary';
import {
  type CivicNewsletterRecord,
  deleteCivicNewsletter,
  getCivicNewslettersAdmin,
  saveCivicNewsletter,
} from '@/lib/actions/civic';
import { buildNewsletterCardExcerpt, NEWSLETTER_CARD_EXCERPT_LENGTH } from '@/lib/news-text';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('@/lib/actions/civic', () => ({
  deleteCivicNewsletter: vi.fn(),
  getCivicNewslettersAdmin: vi.fn(),
  saveCivicNewsletter: vi.fn(),
}));

vi.mock('@/lib/actions/civic-newsletter-broadcast', () => ({
  getCivicNewsletterAudience: vi.fn().mockResolvedValue({ count: 0, excludedCount: 0 }),
  sendCivicNewsletterBroadcast: vi.fn(),
  sendCivicNewsletterTest: vi.fn(),
}));

vi.mock('@/lib/actions/content-links', () => ({
  checkContentLinks: vi.fn().mockResolvedValue({ success: true, data: { broken: [], checked: 0 } }),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function setInputValue(input: HTMLInputElement | HTMLTextAreaElement, value: string) {
  const propsKey = Object.keys(input).find((key) => key.startsWith('__reactProps$'));
  if (!propsKey) throw new Error('React props were not attached to the input');
  const props = (
    input as unknown as Record<
      string,
      { onChange?: (event: { target: { value: string } }) => void }
    >
  )[propsKey];
  if (!props?.onChange) throw new Error('input has no onChange handler');
  props.onChange({ target: { value } });
}

const newsletters: CivicNewsletterRecord[] = [
  {
    slug: 'fall-bulletin',
    title: 'Fall Bulletin',
    date_label: 'October 2026',
    description: 'Election defense across Sacramento County.',
    topics: ['Elections'],
    sort_order: 10,
    published_at: '2026-10-01T00:00:00Z',
  },
  {
    slug: 'choir-night',
    title: 'Choir Night',
    date_label: 'September 2026',
    description: 'Music and organizing in the park.',
    topics: ['Choir Actions'],
    sort_order: 20,
    published_at: '2026-09-01T00:00:00Z',
  },
];

describe('CivicNewsletterManager', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    vi.mocked(deleteCivicNewsletter).mockReset();
    vi.mocked(getCivicNewslettersAdmin).mockReset();
    vi.mocked(saveCivicNewsletter).mockReset();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  it('filters the admin list with the same query contract and reports the result count', async () => {
    await act(async () => {
      root.render(<CivicNewsletterManager initialNewsletters={newsletters} />);
    });

    expect(container.textContent).toContain('Fall Bulletin');
    expect(container.textContent).toContain('Choir Night');

    const search = container.querySelector<HTMLInputElement>(
      '[data-testid="admin-newsletter-search"]'
    );
    if (!search) throw new Error('admin newsletter search did not render');

    await act(async () => {
      setInputValue(search, 'choir');
    });

    expect(container.textContent).toContain('Choir Night');
    expect(container.textContent).not.toContain('Fall Bulletin');
    expect(container.textContent).toContain('Showing 1 of 2 bulletins matching');
    expect(container.textContent).toContain('“choir”');

    const clear = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Clear newsletter search"]'
    );
    expect(clear).not.toBeNull();
    await act(async () => {
      clear?.click();
    });

    expect(container.textContent).toContain('Fall Bulletin');
    expect(container.textContent).toContain('Choir Night');
  });

  it('crops a summary over 220 characters through the shared card crop', async () => {
    const longDescription = LONG_BULLETIN_SUMMARY;
    expect(longDescription.length).toBeGreaterThan(NEWSLETTER_CARD_EXCERPT_LENGTH);

    await act(async () => {
      root.render(
        <CivicNewsletterManager
          initialNewsletters={[{ ...newsletters[0], description: longDescription }, newsletters[1]]}
        />
      );
    });

    const summary = container.querySelector<HTMLElement>(
      '[data-testid="newsletter-card-description"]'
    );

    const text = summary?.textContent ?? '';

    expect(text).toBe(buildNewsletterCardExcerpt(longDescription));
    expect(text.length).toBeGreaterThan(NEWSLETTER_CARD_EXCERPT_LENGTH - 30);
    expect(summary?.className).not.toMatch(/line-clamp/);
    expect(summary?.className).toContain('break-words');
    expect(container.textContent).not.toContain('rideshare pickup corner');
  });

  it('offers an explicit clear action when the admin search has no matches', async () => {
    await act(async () => {
      root.render(<CivicNewsletterManager initialNewsletters={newsletters} />);
    });

    const search = container.querySelector<HTMLInputElement>(
      '[data-testid="admin-newsletter-search"]'
    );
    if (!search) throw new Error('admin newsletter search did not render');

    await act(async () => {
      setInputValue(search, 'not-a-real-bulletin');
    });

    expect(container.textContent).toContain('No newsletters found');
    expect(container.textContent).toContain('Try a broader word');
    const clear = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      /clear search/i.test(button.textContent ?? '')
    );
    expect(clear?.textContent?.trim()).toBe('Clear search');
    await act(async () => {
      clear?.click();
    });

    expect(container.textContent).toContain('Fall Bulletin');
    expect(container.textContent).toContain('Choir Night');
  });

  it('keeps the general reset label when search and topic together empty the admin list', async () => {
    await act(async () => {
      root.render(<CivicNewsletterManager initialNewsletters={newsletters} />);
    });

    const search = container.querySelector<HTMLInputElement>(
      '[data-testid="admin-newsletter-search"]'
    );
    if (!search) throw new Error('admin newsletter search did not render');
    await act(async () => {
      setInputValue(search, 'fall');
    });

    const topic = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.trim().startsWith('Choir Actions')
    );
    if (!topic) throw new Error('admin newsletter topic chip did not render');
    await act(async () => {
      topic.click();
    });

    expect(container.textContent).toContain('No newsletters found');
    expect(container.textContent).toContain('Try a broader word');
    const clear = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Clear filters'
    );
    expect(clear).not.toBeUndefined();
    await act(async () => {
      clear?.click();
    });

    expect(search.value).toBe('');
    expect(container.textContent).toContain('Fall Bulletin');
    expect(container.textContent).toContain('Choir Night');
  });

  it('shows the archive empty copy when the admin list is empty and unfiltered', async () => {
    await act(async () => {
      root.render(<CivicNewsletterManager initialNewsletters={[]} />);
    });

    expect(container.textContent).toContain('No newsletters found');
    expect(container.textContent).toContain('Publish your chapter’s first action bulletin');
    expect(container.textContent).not.toContain('Try a broader word');
    expect(
      [...container.querySelectorAll<HTMLButtonElement>('button')].some((button) =>
        /clear/i.test(button.textContent ?? '')
      )
    ).toBe(false);
  });

  it('shows the loading state while the admin list fetches', async () => {
    vi.mocked(getCivicNewslettersAdmin).mockReturnValue(new Promise<never>(() => {}));
    await act(async () => {
      root.render(<CivicNewsletterManager />);
    });

    expect(container.textContent).toContain('Loading newsletters...');
  });

  it('shows the filtered empty copy when a search is active on an empty admin list', async () => {
    await act(async () => {
      root.render(<CivicNewsletterManager initialNewsletters={[]} />);
    });

    const search = container.querySelector<HTMLInputElement>(
      '[data-testid="admin-newsletter-search"]'
    );
    if (!search) throw new Error('admin newsletter search did not render');
    await act(async () => {
      setInputValue(search, 'anything');
    });

    expect(container.textContent).toContain('No newsletters found');
    expect(container.textContent).toContain('Try a broader word');
    expect(container.textContent).not.toContain('Publish your chapter’s first action bulletin');
  });

  it('opens a row in the shared bulletin editor and returns focus to Edit after close', async () => {
    await act(async () => {
      root.render(<CivicNewsletterManager initialNewsletters={newsletters} />);
    });

    const edit = container.querySelector<HTMLButtonElement>('button[title="Edit newsletter"]');
    if (!edit) throw new Error('admin newsletter edit button did not render');
    edit.focus();

    await act(async () => {
      edit.click();
    });

    expect(document.body.textContent).toContain('Edit bulletin');
    const title = document.querySelector<HTMLInputElement>('#civic-news-title');
    expect(title?.value).toBe('Fall Bulletin');
    expect(document.querySelector<HTMLInputElement>('#civic-news-date-label')?.value).toBe(
      'October 2026'
    );

    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });

    const cancel = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Cancel'
    );
    if (!cancel) throw new Error('bulletin editor cancel button did not render');
    await act(async () => {
      cancel.click();
    });

    expect(document.querySelector('#civic-news-title')).toBeNull();
    act(() => {
      for (const frame of frames) frame(0);
    });
    expect(document.activeElement).toBe(edit);
  });

  it('merges a saved bulletin and refreshes its parent through the shared collection', async () => {
    const onRefreshParent = vi.fn();
    vi.mocked(saveCivicNewsletter).mockResolvedValue({
      success: true,
      data: {
        ...newsletters[0],
        slug: 'fall-bulletin-renamed',
        title: 'Fall Bulletin Updated',
        body: '',
        pdf_url: null,
        archive_url: null,
      },
    });
    await act(async () => {
      root.render(
        <CivicNewsletterManager
          initialNewsletters={newsletters}
          onRefreshParent={onRefreshParent}
        />
      );
    });

    const edit = container.querySelector<HTMLButtonElement>('button[title="Edit newsletter"]');
    if (!edit) throw new Error('admin newsletter edit button did not render');
    edit.focus();
    await act(async () => {
      edit.click();
    });
    await act(async () => {
      await vi.waitFor(() => {
        expect(document.querySelector<HTMLInputElement>('#civic-news-title')?.value).toBe(
          'Fall Bulletin'
        );
      });
    });

    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });

    await act(async () => {
      document.querySelector('form')?.requestSubmit();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.waitFor(() => {
        expect(document.querySelector('#civic-news-title')).toBeNull();
      });
    });

    expect(saveCivicNewsletter).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saveCivicNewsletter).mock.calls[0]?.[0]).toMatchObject({
      original_slug: 'fall-bulletin',
    });
    expect(container.textContent).toContain('Fall Bulletin Updated');
    // A rename replaces the old row instead of leaving both slugs in the list.
    expect(container.textContent?.match(/Fall Bulletin/g) ?? []).toHaveLength(1);
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Bulletin updated');
    expect(onRefreshParent).toHaveBeenCalledTimes(1);
    act(() => {
      for (const frame of frames) frame(0);
    });
  });

  it('adds a new bulletin through the shared collection and refreshes its parent', async () => {
    const onRefreshParent = vi.fn();
    const created: CivicNewsletterRecord = {
      slug: 'new-bulletin',
      title: 'New Bulletin',
      date_label: 'December 2026',
      description: 'A fresh bulletin.',
      body: '',
      pdf_url: null,
      archive_url: null,
      topics: [],
      sort_order: 30,
      published_at: '2026-12-16T00:00:00.000Z',
    };
    vi.mocked(saveCivicNewsletter).mockResolvedValue({ success: true, data: created });
    await act(async () => {
      root.render(
        <CivicNewsletterManager
          initialNewsletters={newsletters}
          onRefreshParent={onRefreshParent}
        />
      );
    });

    const add = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'New Bulletin'
    );
    if (!add) throw new Error('admin newsletter add button did not render');
    await act(async () => {
      add.click();
    });
    await act(async () => {
      await vi.waitFor(() => {
        expect(document.querySelector<HTMLInputElement>('#civic-news-title')).not.toBeNull();
      });
    });

    const title = document.querySelector<HTMLInputElement>('#civic-news-title');
    const description = document.querySelector<HTMLTextAreaElement>('#civic-news-description');
    if (!title || !description) throw new Error('bulletin create fields did not render');
    await act(async () => {
      setInputValue(title, 'New Bulletin');
      setInputValue(description, 'A fresh bulletin.');
    });

    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });

    await act(async () => {
      document.querySelector('form')?.requestSubmit();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.waitFor(() => {
        expect(document.querySelector('#civic-news-title')).toBeNull();
      });
    });

    expect(saveCivicNewsletter).toHaveBeenCalledTimes(1);
    expect(vi.mocked(saveCivicNewsletter).mock.calls[0]?.[0]?.original_slug).toBeUndefined();
    expect(container.textContent).toContain('New Bulletin');
    expect(container.querySelectorAll('h4')).toHaveLength(3);
    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith('Bulletin added');
    expect(onRefreshParent).toHaveBeenCalledTimes(1);
    act(() => {
      for (const frame of frames) frame(0);
    });
  });

  it('deletes a row through the shared collection and refreshes its parent', async () => {
    const onRefreshParent = vi.fn();
    vi.mocked(deleteCivicNewsletter).mockResolvedValue({ success: true });
    await act(async () => {
      root.render(
        <CivicNewsletterManager
          initialNewsletters={newsletters}
          onRefreshParent={onRefreshParent}
        />
      );
    });

    const remove = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete newsletter Fall Bulletin"]'
    );
    expect(remove).not.toBeNull();
    await act(async () => {
      remove?.click();
    });

    const confirm = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Delete'
    );
    if (!confirm) throw new Error('admin newsletter delete confirm button did not render');
    await act(async () => {
      confirm.click();
      await Promise.resolve();
    });
    await act(async () => {
      await vi.waitFor(() => {
        expect(container.textContent).not.toContain('Fall Bulletin');
      });
    });

    expect(deleteCivicNewsletter).toHaveBeenCalledWith('fall-bulletin');
    expect(container.textContent).toContain('Choir Night');
    expect(toast.success).toHaveBeenCalledWith('Bulletin deleted');
    expect(onRefreshParent).toHaveBeenCalledTimes(1);
  });

  it('keeps a row when the shared delete rejects and reports the admin error message', async () => {
    const onRefreshParent = vi.fn();
    vi.mocked(deleteCivicNewsletter).mockRejectedValue(new Error('network down'));
    await act(async () => {
      root.render(
        <CivicNewsletterManager
          initialNewsletters={newsletters}
          onRefreshParent={onRefreshParent}
        />
      );
    });

    const remove = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete newsletter Fall Bulletin"]'
    );
    expect(remove).not.toBeNull();
    await act(async () => {
      remove?.click();
    });
    const confirm = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === 'Delete'
    );
    if (!confirm) throw new Error('admin newsletter delete confirm button did not render');
    await act(async () => {
      confirm.click();
      await Promise.resolve();
    });

    await act(async () => {
      await vi.waitFor(() => {
        expect(toast.error).toHaveBeenCalledWith('network down');
      });
    });
    expect(container.textContent).toContain('Fall Bulletin');
    expect(container.textContent).toContain('Choir Night');
    expect(toast.success).not.toHaveBeenCalled();
    expect(onRefreshParent).not.toHaveBeenCalled();
  });

  it('filters the admin list by topic and returns to the complete archive', async () => {
    await act(async () => {
      root.render(<CivicNewsletterManager initialNewsletters={newsletters} />);
    });

    const topic = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.trim().startsWith('Choir Actions')
    );
    expect(topic).not.toBeUndefined();

    await act(async () => {
      topic?.click();
    });

    expect(container.textContent).toContain('Choir Night');
    expect(container.textContent).not.toContain('Fall Bulletin');
    expect(container.textContent).toContain('Showing 1 of 2 bulletins in Choir Actions');

    const allTopics = [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) =>
      button.textContent?.trim().startsWith('All Topics')
    );
    expect(allTopics).not.toBeUndefined();

    await act(async () => {
      allTopics?.click();
    });

    expect(container.textContent).toContain('Fall Bulletin');
    expect(container.textContent).toContain('Choir Night');
  });
});
