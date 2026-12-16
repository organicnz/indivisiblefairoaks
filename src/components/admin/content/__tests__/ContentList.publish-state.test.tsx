// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentList } from '@/components/admin/content/ContentList';
import type { ContentListRow } from '@/lib/actions/content';

const deleteContent = vi.hoisted(() => vi.fn());
const setContentStatus = vi.hoisted(() => vi.fn());
const routerPush = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
const searchParams = vi.hoisted(() => ({ current: null as URLSearchParams | null }));

vi.mock('@/lib/actions/content', () => ({ deleteContent, setContentStatus }));
vi.mock('sonner', () => ({ toast }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: routerPush }),
  useSearchParams: () => searchParams.current ?? new URLSearchParams(),
}));

// The page-copy hook fetches on mount. These tests exercise publish/view
// state, so a stable synchronous surface keeps that unrelated async update
// inside the test boundary instead of leaking into every case.
vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({
    dataPoints: {},
    get: () => '',
    loading: false,
    refresh: vi.fn(),
  }),
}));

/**
 * A draft has no public page.
 *
 * `getPublishedContent` filters to published rows, so the View link used to send
 * a draft to an HTTP 200 "Page Not Found" — indistinguishable from a typo'd
 * slug. That is the AGENTS.md "no fake controls" failure: a control that looks
 * like it works and does not.
 */
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = (over: Partial<ContentListRow> = {}): ContentListRow =>
  ({
    id: 7,
    title: 'Meeting notes',
    slug: 'meeting-notes',
    excerpt: null,
    type: 'post',
    status: 'publish',
    published_at: '2026-09-20T18:00:00.000Z',
    featured_image: null,
    updated_at: '2026-09-20T18:00:00.000Z',
    created_at: '2026-09-01T18:00:00.000Z',
    ...over,
  }) as ContentListRow;

describe('ContentList publish-state actions', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    routerPush.mockClear();
    toast.error.mockReset();
    toast.success.mockReset();
    setContentStatus.mockReset();
    searchParams.current = new URLSearchParams();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (rows: ContentListRow[]) => {
    act(() => {
      root.render(
        <ContentList initialRows={rows} initialTotal={rows.length} initialPage={1} pageSize={25} />
      );
    });
  };

  const action = (label: string) =>
    [...container.querySelectorAll('a')].find((a) => a.textContent?.trim() === label);

  it('renders one shared publish-state badge with the exact label', () => {
    render([row()]);

    let badges = container.querySelectorAll<HTMLElement>('[data-testid="content-status-badge"]');
    expect(badges).toHaveLength(1);
    expect(badges[0].getAttribute('data-variant')).toBe('table');
    expect(badges[0].textContent).toBe('Published');

    render([row({ status: 'draft' })]);

    badges = container.querySelectorAll<HTMLElement>('[data-testid="content-status-badge"]');
    expect(badges).toHaveLength(1);
    expect(badges[0].textContent).toBe('Draft');
  });

  it('offers View, pointing at the live URL, for a published page', () => {
    render([row()]);
    expect(action('View')?.getAttribute('href')).toBe('/meeting-notes');
    expect(action('Preview')).toBeUndefined();
  });

  it('never links a draft to a URL that cannot resolve', () => {
    render([row({ status: 'draft' })]);
    // The dangerous link — a draft's slug as if it were live — must be absent.
    expect(action('View')).toBeUndefined();
    expect(
      [...container.querySelectorAll('a')].some((a) => a.getAttribute('href') === '/meeting-notes')
    ).toBe(false);
  });

  it('sends a draft to the editor preview instead, and says why', () => {
    render([row({ status: 'draft' })]);
    const preview = action('Preview');
    expect(preview?.getAttribute('href')).toBe('/admin/content/7');
    expect(preview?.getAttribute('title')).toMatch(/not published yet/i);
  });

  it('keeps Publish available on a draft, so the fix does not hide the way out', () => {
    render([row({ status: 'draft' })]);
    const publish = [...container.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Publish'
    );
    expect(publish).toBeDefined();
  });

  it('opens the page when a publish is refused, so the link override is reachable', async () => {
    setContentStatus.mockResolvedValue({
      success: false,
      error:
        'Not saved: one link points at a page or upload that is not on the site — /not-a-page. Fix the link, or go ahead anyway.',
    });
    render([row({ status: 'draft' })]);
    const publish = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Publish'
    );
    expect(publish).toBeDefined();

    await act(async () => {
      publish?.click();
    });

    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining('/not-a-page'),
      expect.objectContaining({
        action: expect.objectContaining({ label: 'Open page' }),
      })
    );

    const options = toast.error.mock.calls.at(-1)?.[1] as
      | { action?: { onClick?: () => void } }
      | undefined;
    act(() => options?.action?.onClick?.());
    expect(routerPush).toHaveBeenCalledWith('/admin/content/7');
  });

  it('names the row type from its content-type module', () => {
    render([row({ type: 'post' }), row({ id: 8, title: 'About', slug: 'about', type: 'page' })]);

    const badge = (label: string) =>
      [...container.querySelectorAll('span')].find((span) => span.textContent?.trim() === label);

    expect(badge('Post')?.className).toContain('bg-blue-50');
    expect(badge('Page')?.className).toContain('bg-surface-muted');
  });

  it('marks a slug served by a coded route as unreachable and names the reason', () => {
    render([row({ slug: 'faqs' })]);
    const badge = [...container.querySelectorAll('span')].find((span) =>
      span.textContent?.startsWith('Unreachable')
    );
    expect(badge).toBeDefined();
    expect(badge?.getAttribute('title')).toMatch(/served by a site route/i);
    expect(container.textContent).toMatch(/their own URL will not show this content/i);
  });

  it('marks a legacy redirect slug as unreachable with the redirect reason', () => {
    render([row({ slug: 'about-us' })]);
    const badge = [...container.querySelectorAll('span')].find((span) =>
      span.textContent?.startsWith('Unreachable')
    );
    expect(badge?.getAttribute('title')).toMatch(/legacy Google Sites path/i);
  });

  it('leaves an ordinary CMS slug unmarked', () => {
    render([row()]);
    expect(container.textContent).not.toContain('Unreachable');
  });

  it('toggles the unreachable filter through the URL so paging stays server-side', async () => {
    render([row({ slug: 'faqs' })]);
    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(checkbox).not.toBeNull();

    await act(async () => {
      checkbox?.click();
    });

    expect(routerPush).toHaveBeenCalledWith('/admin/content?hide=unreachable');
  });

  it('reads the unreachable filter from the URL', () => {
    searchParams.current = new URLSearchParams('hide=unreachable');
    render([row({ slug: 'faqs' })]);
    expect(container.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(true);
  });

  it('keeps typed search text when a filter changes', async () => {
    render([row()]);
    const input = container.querySelector<HTMLInputElement>('input[type="search"]');
    expect(input).not.toBeNull();
    if (!input) return;

    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(input, 'meeting');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    await act(async () => {
      checkbox?.click();
    });

    expect(routerPush).toHaveBeenCalledWith('/admin/content?q=meeting&hide=unreachable');
  });

  it('keeps typed search text when paging', () => {
    act(() => {
      root.render(
        <ContentList initialRows={[row()]} initialTotal={30} initialPage={1} pageSize={25} />
      );
    });

    const input = container.querySelector<HTMLInputElement>('input[type="search"]');
    expect(input).not.toBeNull();
    if (!input) return;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(input, 'meeting');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const next = [...container.querySelectorAll('a')].find((a) => a.textContent?.trim() === 'Next');
    expect(next?.getAttribute('href')).toBe('/admin/content?q=meeting&page=2');
  });

  it('preserves every applied filter when paging', () => {
    searchParams.current = new URLSearchParams(
      'status=draft&type=post&q=%20meeting%20&hide=unreachable&page=2'
    );
    act(() => {
      root.render(
        <ContentList
          initialRows={[row({ status: 'draft' })]}
          initialTotal={90}
          initialPage={2}
          pageSize={25}
        />
      );
    });

    expect(action('Previous')?.getAttribute('href')).toBe(
      '/admin/content?status=draft&type=post&q=meeting&hide=unreachable&page=1'
    );
    expect(action('Next')?.getAttribute('href')).toBe(
      '/admin/content?status=draft&type=post&q=meeting&hide=unreachable&page=3'
    );
  });

  it('drops the page and keeps other filters when a filter changes', async () => {
    searchParams.current = new URLSearchParams(
      'status=draft&type=post&q=meeting&hide=unreachable&page=2'
    );
    render([row({ status: 'draft' })]);

    const checkbox = container.querySelector<HTMLInputElement>('input[type="checkbox"]');
    expect(checkbox?.checked).toBe(true);
    await act(async () => {
      checkbox?.click();
    });

    expect(routerPush).toHaveBeenCalledWith('/admin/content?status=draft&type=post&q=meeting');
  });

  it('clears all filters in one action', async () => {
    searchParams.current = new URLSearchParams('q=meeting&status=draft&hide=unreachable');
    render([row()]);

    const clear = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Clear filters'
    );
    expect(clear).toBeDefined();

    await act(async () => {
      clear?.click();
    });

    expect(routerPush).toHaveBeenCalledWith('/admin/content');
  });

  it('offers a way back from an empty out-of-range page', () => {
    act(() => {
      root.render(<ContentList initialRows={[]} initialTotal={1} initialPage={2} pageSize={25} />);
    });

    expect(container.textContent).toContain('That page is out of range.');
    expect(container.querySelector('nav[aria-label="Pagination"]')?.textContent).toContain(
      'No rows on this page'
    );
    const back = [...container.querySelectorAll('a')].find(
      (link) => link.textContent?.trim() === 'Go to first page'
    );
    expect(back?.getAttribute('href')).toBe('/admin/content?page=1');
  });

  it('treats a whitespace-only search as unfiltered, matching the server', () => {
    searchParams.current = new URLSearchParams('q=%20');
    render([]);

    expect(container.textContent).toContain('No pages yet.');
    expect(container.textContent).not.toContain('No pages match these filters.');
  });

  it('does not call a filtered empty list the first page', () => {
    searchParams.current = new URLSearchParams('q=missing');
    render([]);
    expect(container.textContent).toContain('Create a new page');
  });

  it('keeps empty-state copy tied to applied filters', () => {
    render([]);
    const input = container.querySelector<HTMLInputElement>('input[type="search"]');
    expect(input).not.toBeNull();
    if (!input) return;
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(input, 'meeting');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(container.textContent).toContain('Clear filters');
    expect(container.textContent).toContain('No pages yet.');
    expect(container.textContent).toContain('Create the first page');
  });

  it('normalizes invalid status and type filters', () => {
    searchParams.current = new URLSearchParams('status=bogus&type=bogus');
    render([row()]);

    const status = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by status"]'
    );
    const type = container.querySelector<HTMLSelectElement>('select[aria-label="Filter by type"]');
    expect(status?.value).toBe('all');
    expect(type?.value).toBe('all');
    expect(container.textContent).not.toContain('Clear filters');
  });

  it('reports how many rows the filter is hiding', () => {
    searchParams.current = new URLSearchParams('hide=unreachable');
    act(() => {
      root.render(
        <ContentList
          initialRows={[row()]}
          initialTotal={1}
          initialPage={1}
          pageSize={25}
          hiddenCount={14}
        />
      );
    });
    expect(container.textContent).toContain('14 unreachable rows hidden');
  });

  it('formats the updated date through the shared formatter with the host locale', () => {
    const updatedAt = '2026-09-20T18:00:00.000Z';
    const expected = new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(updatedAt));
    render([row({ updated_at: updatedAt })]);

    expect(container.querySelectorAll('tbody td')[3]?.textContent).toBe(expected);
  });

  it('renders a dash for a missing or empty updated date and preserves Invalid Date text', () => {
    render([row({ updated_at: null })]);
    expect(container.querySelectorAll('tbody td')[3]?.textContent).toBe('—');

    render([row({ updated_at: '' })]);
    expect(container.querySelectorAll('tbody td')[3]?.textContent).toBe('—');

    render([row({ updated_at: 'not-a-date' })]);
    expect(container.querySelectorAll('tbody td')[3]?.textContent).toBe('Invalid Date');
  });
});
