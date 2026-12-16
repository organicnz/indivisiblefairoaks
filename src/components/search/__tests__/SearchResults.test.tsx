// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SearchResults } from '@/components/search/SearchResults';
import { resultDate } from '@/components/search/search-data';
import type { RankedContentRow } from '@/lib/queries/search';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const DATA_POINTS = { 'search.results.logbook': 'From the logbook & pages' };

const POST: RankedContentRow = {
  id: 1,
  title: 'Meeting notes',
  slug: 'meeting-notes',
  type: 'post',
  created_at: '2026-10-10T12:00:00.000Z',
};

describe('search result dates', () => {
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

  const render = (posts: RankedContentRow[]) => {
    act(() => {
      root.render(<SearchResults posts={posts} dataPoints={DATA_POINTS} />);
    });
  };

  it('formats present dates and returns null for absent, empty and invalid values', () => {
    expect(resultDate('2026-10-10T12:00:00.000Z')).toBe('Oct 10, 2026');
    expect(resultDate(null)).toBeNull();
    expect(resultDate('')).toBeNull();
    expect(resultDate('not-a-date')).toBeNull();
  });

  it('renders a valid result date with the type stamp and singular count', () => {
    render([POST]);

    expect(container.textContent).toContain('1 result found. Open an entry to read the full page.');
    const link = container.querySelector<HTMLAnchorElement>('a[href="/meeting-notes"]');
    expect(link).not.toBeNull();
    expect(link?.textContent).toContain('post');
    expect(link?.textContent).toContain('Oct 10, 2026');
  });

  it('omits the date for missing or invalid created_at and defaults the type to Page', () => {
    render([
      { ...POST, id: 2, slug: 'no-date', type: null, created_at: null },
      { ...POST, id: 3, slug: 'bad-date', type: null, created_at: 'not-a-date' },
    ]);

    expect(container.textContent).toContain('2 results found.');
    const noDate = container.querySelector('a[href="/no-date"]');
    const badDate = container.querySelector('a[href="/bad-date"]');
    expect(noDate?.textContent).toContain('Page');
    expect(noDate?.textContent).not.toContain('Oct');
    expect(badDate?.textContent).not.toContain('Oct');
    expect(noDate?.querySelector('.civic-meta')).toBeNull();
    expect(badDate?.querySelector('.civic-meta')).toBeNull();
  });
});
