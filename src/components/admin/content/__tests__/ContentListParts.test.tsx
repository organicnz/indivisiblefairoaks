// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentListFilters } from '@/components/admin/content/ContentListFilters';
import { ContentListPagination } from '@/components/admin/content/ContentListPagination';
import { ContentListTable } from '@/components/admin/content/ContentListTable';
import { useContentListActions } from '@/components/admin/content/useContentListActions';
import type { ContentListRow } from '@/lib/actions/content';

const deleteContent = vi.hoisted(() => vi.fn());
const setContentStatus = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock('@/lib/actions/content', () => ({ deleteContent, setContentStatus }));
vi.mock('sonner', () => ({ toast }));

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

describe('ContentList filters and table', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    deleteContent.mockReset();
    setContentStatus.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('routes filter field changes through normalized callbacks and renders hidden count', () => {
    const onStatusChange = vi.fn();
    const onTypeChange = vi.fn();
    const onHideChange = vi.fn();
    const onQueryChange = vi.fn();
    const onApply = vi.fn();
    const onClear = vi.fn();
    act(() => {
      root.render(
        <ContentListFilters
          query="rally"
          status="draft"
          type="post"
          hideUnreachable
          hiddenCount={14}
          hasFilters
          onQueryChange={onQueryChange}
          onStatusChange={onStatusChange}
          onTypeChange={onTypeChange}
          onHideChange={onHideChange}
          onApply={onApply}
          onClear={onClear}
        />
      );
    });

    expect(container.textContent).toContain('14 unreachable rows hidden');
    const status = container.querySelector<HTMLSelectElement>(
      'select[aria-label="Filter by status"]'
    );
    act(() => {
      if (status) {
        status.value = 'publish';
        status.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
    expect(onStatusChange).toHaveBeenCalledWith('publish');

    const clear = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Clear filters'
    );
    act(() => clear?.click());
    expect(onClear).toHaveBeenCalled();
  });

  it('renders published and draft rows with the right public link semantics', () => {
    const onToggle = vi.fn();
    const onDelete = vi.fn();
    act(() => {
      root.render(
        <ContentListTable
          rows={[row(), row({ id: 8, title: 'Draft notes', status: 'draft' })]}
          busyId={null}
          onToggle={onToggle}
          onDelete={onDelete}
        />
      );
    });

    const links = [...container.querySelectorAll('a')];
    expect(links.find((link) => link.textContent?.trim() === 'View')?.getAttribute('href')).toBe(
      '/meeting-notes'
    );
    const preview = [...container.querySelectorAll('a')].find(
      (link) => link.textContent?.trim() === 'Preview'
    );
    expect(preview?.getAttribute('href')).toBe('/admin/content/8');
    expect(container.querySelectorAll('[data-testid="content-status-badge"]')).toHaveLength(2);

    const publish = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Publish'
    );
    act(() => publish?.click());
    expect(onToggle).toHaveBeenCalledWith(expect.objectContaining({ id: 8 }));
  });

  it('renders the URL-driven summary and previous/next page links', () => {
    act(() => {
      root.render(
        <ContentListPagination
          pageOutOfRange={false}
          initialPage={2}
          pageSize={25}
          initialTotal={60}
          totalPages={3}
          isPending={false}
          hrefForPage={(page) => `/admin/content?page=${page}`}
        />
      );
    });

    expect(container.textContent).toContain('26–50 of 60');
    const links = [...container.querySelectorAll('a')];
    expect(
      links.find((link) => link.textContent?.trim() === 'Previous')?.getAttribute('href')
    ).toBe('/admin/content?page=1');
    expect(links.find((link) => link.textContent?.trim() === 'Next')?.getAttribute('href')).toBe(
      '/admin/content?page=3'
    );
  });

  it('owns toggle/delete transitions and clears busy state after a rejection', async () => {
    const router = { push: vi.fn(), refresh: vi.fn() };
    const actionsRef: { current: ReturnType<typeof useContentListActions> | null } = {
      current: null,
    };
    const getActions = () => {
      if (!actionsRef.current) throw new Error('hook did not render');
      return actionsRef.current;
    };
    function Harness() {
      actionsRef.current = useContentListActions(router);
      return null;
    }
    act(() => root.render(<Harness />));
    getActions();

    setContentStatus.mockResolvedValue({ success: true });
    await act(async () => {
      await getActions().handleToggle(row({ status: 'draft' }));
    });
    expect(setContentStatus).toHaveBeenCalledWith(7, 'publish');
    expect(toast.success).toHaveBeenCalledWith('Published “Meeting notes”');
    expect(router.refresh).toHaveBeenCalled();
    expect(getActions().busyId).toBeNull();

    deleteContent.mockRejectedValueOnce(new Error('boom'));
    await act(async () => {
      await getActions().handleDelete(row());
    });
    expect(toast.error).toHaveBeenCalledWith('Content could not be deleted');
    expect(getActions().busyId).toBeNull();
  });
});
