// @vitest-environment jsdom-same-realm
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentRow } from '@/components/admin/dashboard/dashboard-types';
import { RecentContent } from '@/components/admin/dashboard/RecentContent';
import { ComposerWorkspaceHeader } from '@/components/compose/ComposerWorkspaceHeader';

vi.mock('@/hooks/useDataPoints', () => ({
  useDataPoints: () => ({
    dataPoints: {},
    get: () => '',
    loading: false,
    refresh: vi.fn(),
  }),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PUBLISHED_ROW: ContentRow = {
  id: 7,
  title: 'Meeting notes',
  slug: 'meeting-notes',
  status: 'publish',
  type: 'post',
  updated_at: '2026-09-20T18:00:00.000Z',
};

/**
 * The content status badge is rendered by more than one admin surface. These
 * tests render the consumers, not the badge alone, and require exactly one
 * shared marker with the exact label. A surface that copies the span back
 * fails because the marker disappears.
 */
describe('ContentStatusBadge consumers', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  const render = async (node: ReactNode) => {
    await act(async () => {
      root.render(node);
    });
  };

  const badge = () => {
    const markers = container.querySelectorAll<HTMLElement>('[data-testid="content-status-badge"]');
    expect(markers).toHaveLength(1);
    return markers[0];
  };

  it('renders the composer header badge with the exact published and draft labels', async () => {
    await render(
      <ComposerWorkspaceHeader
        id={7}
        title="Meeting notes"
        slug="meeting-notes"
        status="publish"
        publicHref="/meeting-notes"
        conflict={null}
      />
    );

    expect(badge().getAttribute('data-variant')).toBe('composer');
    expect(badge().getAttribute('data-status')).toBe('publish');
    expect(badge().textContent).toBe('Published');

    await render(
      <ComposerWorkspaceHeader
        id={7}
        title="Meeting notes"
        slug="meeting-notes"
        status="draft"
        publicHref={null}
        conflict={null}
      />
    );

    expect(badge().getAttribute('data-status')).toBe('draft');
    expect(badge().textContent).toBe('Draft');
  });

  it('renders the dashboard badge with the exact published and draft labels', async () => {
    await render(<RecentContent dataPoints={{}} recentContent={[PUBLISHED_ROW]} />);

    expect(badge().getAttribute('data-variant')).toBe('dashboard');
    expect(badge().getAttribute('data-status')).toBe('publish');
    expect(badge().textContent).toBe('Published');

    await render(
      <RecentContent dataPoints={{}} recentContent={[{ ...PUBLISHED_ROW, status: 'draft' }]} />
    );

    expect(badge().getAttribute('data-status')).toBe('draft');
    expect(badge().textContent).toBe('Draft');
  });
});
