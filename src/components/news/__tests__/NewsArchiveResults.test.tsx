// @vitest-environment jsdom-same-realm
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NewsArchiveResults } from '@/components/news/NewsArchiveResults';
import { CARD_POST as POST } from '@/lib/__tests__/fixtures/card-fixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/image', () => ({
  default: (props: { src?: string; alt?: string; className?: string; sizes?: string }) => {
    const { src, alt, className, sizes } = props;
    return createElement('img', { src, alt, className, sizes });
  },
}));

const SECOND_POST = {
  ...POST,
  id: 102,
  title: 'Second dispatch from the campaign',
  slug: 'second-dispatch',
  published_at: '2026-10-08T12:00:00Z',
};

describe('NewsArchiveResults story card wiring', () => {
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

  const render = async (node: ReactNode) => {
    await act(async () => {
      root.render(node);
    });
  };

  const footers = () => [
    ...container.querySelectorAll<HTMLElement>('[data-testid="story-card-footer"]'),
  ];

  it('renders searched results as supporting cards with the query', async () => {
    await render(
      <NewsArchiveResults
        posts={[POST, SECOND_POST]}
        query="schools"
        searching
        isAdmin
        onClearSearch={vi.fn()}
      />
    );

    expect(container.textContent).toContain('2 stories');
    expect(container.querySelector('article')?.className).toContain('civic-card-lift');
    expect(footers().map((footer) => footer.getAttribute('data-variant'))).toEqual([
      'card',
      'card',
    ]);
    expect(container.querySelectorAll('a[href^="/admin/content/"]')).toHaveLength(2);
    expect(container.querySelectorAll('mark').length).toBeGreaterThan(0);
    expect(container.textContent).not.toContain('Lead story');
  });

  it('renders the searched empty state and clears the query', async () => {
    const onClearSearch = vi.fn();
    await render(
      <NewsArchiveResults
        posts={[]}
        query="missing"
        searching
        isAdmin={false}
        onClearSearch={onClearSearch}
      />
    );

    expect(container.textContent).toContain('No matching stories');
    expect(container.textContent).toContain(
      'No published stories match “missing”. Try a broader word or clear the search.'
    );
    expect(container.querySelector('article')).toBeNull();
    const panel = container.querySelector<HTMLDivElement>('#news-results > .civic-panel');
    expect(panel?.className).toContain('civic-panel');
    expect(panel?.className).toContain('items-center');
    expect(panel?.firstElementChild?.tagName).toBe('SPAN');
    expect(panel?.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    expect(panel?.querySelector('svg')?.classList.contains('lucide-search')).toBe(true);

    const clear = container.querySelector<HTMLButtonElement>('button');
    if (!clear) throw new Error('Clear search button did not render');
    await act(async () => {
      clear.click();
    });
    expect(onClearSearch).toHaveBeenCalledTimes(1);
  });

  it('renders the archive empty state without an admin action for readers', async () => {
    await render(
      <NewsArchiveResults
        posts={[]}
        query=""
        searching={false}
        isAdmin={false}
        onClearSearch={vi.fn()}
      />
    );

    expect(container.textContent).toContain('No stories yet');
    expect(container.textContent).toContain(
      'No published articles yet. Check back soon for deep-dive campaign reports and commentary!'
    );
    expect(container.querySelector('a[href="/admin/content/new?type=post"]')).toBeNull();
    const panel = container.querySelector<HTMLDivElement>('#news-results');
    expect(panel?.className).toContain('civic-panel');
    expect(panel?.className).toContain('items-center');
    expect(panel?.firstElementChild?.tagName).toBe('SPAN');
    expect(panel?.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    expect(panel?.querySelector('svg')?.classList.contains('lucide-file-text')).toBe(true);
  });

  it('renders the archive empty state with the admin add link', async () => {
    await render(
      <NewsArchiveResults posts={[]} query="" searching={false} isAdmin onClearSearch={vi.fn()} />
    );

    const addLink = container.querySelector<HTMLAnchorElement>(
      'a[href="/admin/content/new?type=post"]'
    );
    expect(addLink?.textContent).toContain('Add the First News Post');
  });

  it('keeps the archive empty branch ahead of a stale query when not searching', async () => {
    await render(
      <NewsArchiveResults
        posts={[]}
        query="stale query"
        searching={false}
        isAdmin={false}
        onClearSearch={vi.fn()}
      />
    );

    expect(container.textContent).toContain('No stories yet');
    expect(container.textContent).not.toContain('No matching stories');
    expect(container.querySelector('[data-testid="story-card-footer"]')).toBeNull();
  });

  it('does not add an admin action to the searched empty state for admins', async () => {
    await render(
      <NewsArchiveResults posts={[]} query="missing" searching isAdmin onClearSearch={vi.fn()} />
    );

    expect(container.textContent).toContain('No matching stories');
    expect(container.querySelector('a[href="/admin/content/new?type=post"]')).toBeNull();
    expect(container.querySelector('a[href^="/admin/content/"]')).toBeNull();
  });

  it('renders a single lead story with query highlight and admin edit', async () => {
    await render(
      <NewsArchiveResults
        posts={[POST]}
        query="schools"
        searching={false}
        isAdmin
        onClearSearch={vi.fn()}
      />
    );

    expect(container.textContent).toContain('Lead story');
    expect(container.querySelectorAll('article')).toHaveLength(1);
    expect(container.querySelector('article')?.className).toBe(
      'civic-panel group min-w-0 overflow-hidden'
    );
    expect(footers().map((footer) => footer.getAttribute('data-variant'))).toEqual(['lead']);
    expect(container.querySelector('a[href="/admin/content/101"]')).not.toBeNull();
    expect(container.querySelectorAll('mark').length).toBeGreaterThan(0);
  });

  it('renders the lead story plus supporting cards for a populated archive', async () => {
    await render(
      <NewsArchiveResults
        posts={[POST, SECOND_POST]}
        query=""
        searching={false}
        isAdmin={false}
        onClearSearch={vi.fn()}
      />
    );

    expect(container.querySelectorAll('article')).toHaveLength(2);
    expect(footers().map((footer) => footer.getAttribute('data-variant'))).toEqual([
      'lead',
      'card',
    ]);
    expect(container.querySelector('a[href^="/admin"]')).toBeNull();
    expect(container.querySelectorAll('mark')).toHaveLength(0);
  });
});
