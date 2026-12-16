// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RecentNewsSection } from '@/components/admin/news/RecentNewsSection';
import type { ContentListRow } from '@/lib/actions/content';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const NOW = Date.parse('2026-10-15T12:00:00.000Z');

function row(overrides: Partial<ContentListRow> = {}): ContentListRow {
  return {
    id: 7,
    title: 'Chapter dispatch',
    slug: 'chapter-dispatch',
    excerpt: 'A dispatch from the chapter.',
    type: 'post',
    status: 'publish',
    published_at: '2026-10-15T12:00:00.000Z',
    featured_image: null,
    updated_at: '2026-10-14T20:00:00.000Z',
    created_at: '2026-10-01T12:00:00.000Z',
    ...overrides,
  };
}

describe('RecentNewsSection', () => {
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

  const render = (rows: ContentListRow[]) => {
    act(() => {
      root.render(<RecentNewsSection rows={rows} now={NOW} />);
    });
  };

  it('renders the empty state when there are no news posts yet', () => {
    render([]);

    expect(container.textContent).toContain('No news posts yet');
    expect(container.textContent).toContain('Add News');
    expect(container.querySelector('a[href="/admin/content/new?type=post"]')).not.toBeNull();
    expect(container.querySelector('ul')).toBeNull();
  });

  it('renders draft, scheduled and published rows with their dates and links', () => {
    render([
      row({
        id: 1,
        title: 'Draft dispatch',
        slug: 'draft-dispatch',
        status: 'draft',
        updated_at: '2026-10-10T02:00:00.000Z',
      }),
      row({
        id: 2,
        title: 'Scheduled dispatch',
        slug: 'scheduled-dispatch',
        status: 'publish',
        published_at: '2026-10-16T02:00:00.000Z',
      }),
      row({
        id: 3,
        title: 'Live dispatch',
        slug: 'live-dispatch',
        status: 'publish',
        excerpt: null,
      }),
    ]);

    const items = [...container.querySelectorAll('li')];
    expect(items).toHaveLength(3);

    expect(items[0].textContent).toContain('Draft');
    expect(items[0].textContent).toContain('Updated Oct 9, 2026');
    expect(items[0].querySelector('a[href="/live-dispatch"]')).toBeNull();
    expect(items[0].querySelector('a[href="/admin/content/1"]')).not.toBeNull();

    expect(items[1].textContent).toContain('Scheduled');
    expect(items[1].textContent).toContain('Scheduled for Oct 15, 2026');
    expect(items[1].querySelector('a[href="/scheduled-dispatch"]')).toBeNull();

    expect(items[2].textContent).toContain('Published');
    expect(items[2].textContent).toContain('Published Oct 15, 2026');
    expect(items[2].textContent).toContain('No excerpt yet — open the post to add one.');
    expect(
      items[2].querySelector<HTMLAnchorElement>('a[href="/live-dispatch"]')?.getAttribute('target')
    ).toBe('_blank');
  });

  it('keeps the Manage all news entry and missing-date fallback wired', () => {
    render([row({ status: 'draft', updated_at: null })]);

    const manage = [...container.querySelectorAll('a')].find((anchor) =>
      anchor.textContent?.includes('Manage all news')
    );
    expect(manage?.getAttribute('href')).toBe('/admin/content?type=post');
    expect(container.textContent).toContain('Updated No date');
  });
});
