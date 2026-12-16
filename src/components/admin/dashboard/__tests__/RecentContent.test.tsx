// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentRow } from '@/components/admin/dashboard/dashboard-types';
import { RecentContent } from '@/components/admin/dashboard/RecentContent';

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({
    dataPoints: {},
    get: () => '',
    loading: false,
    refresh: vi.fn(),
  }),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function row(overrides: Partial<ContentRow> = {}): ContentRow {
  return {
    id: 7,
    title: 'Meeting notes',
    slug: 'meeting-notes',
    status: 'publish',
    type: 'post',
    updated_at: '2026-09-20T18:00:00.000Z',
    ...overrides,
  };
}

describe('RecentContent dates', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (recentContent: ContentRow[]) => {
    act(() => {
      root.render(<RecentContent dataPoints={{}} recentContent={recentContent} />);
    });
  };

  const itemText = () => container.querySelector('li')?.textContent ?? '';

  it('formats an updated_at timestamp with the short date and falls back to page type', () => {
    render([row({ type: null })]);

    expect(itemText()).toContain('page');
    expect(itemText()).toContain('Sep 20, 2026');
  });

  it('renders N/A for a missing or empty updated_at and preserves Invalid Date text', () => {
    render([row({ updated_at: null })]);
    expect(itemText()).toContain('N/A');

    render([row({ updated_at: '' })]);
    expect(itemText()).toContain('N/A');

    render([row({ updated_at: 'not-a-date' })]);
    expect(itemText()).toContain('Invalid Date');
  });

  it('renders the empty-state message when there is no recent content', () => {
    render([]);

    expect(container.textContent).toContain('No pages or posts yet.');
    expect(container.querySelector('li')).toBeNull();
  });
});
