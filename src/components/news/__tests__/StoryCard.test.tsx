// @vitest-environment jsdom-same-realm
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoryCard } from '@/components/news/StoryCard';
import { CARD_POST as POST } from '@/lib/__tests__/fixtures/card-fixtures';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/image', () => ({
  default: (props: { src?: string; alt?: string; className?: string; sizes?: string }) => {
    const { src, alt, className, sizes } = props;
    return createElement('img', { src, alt, className, sizes });
  },
}));

const IMAGE_SRC = 'https://example.test/story.jpg';
const IMAGE_CLASS =
  'object-cover transition-transform duration-500 group-hover:scale-[1.02] motion-reduce:transform-none motion-reduce:transition-none';

describe('StoryCard', () => {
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

  it('renders the lead layout with image, admin edit, search highlight and footer', async () => {
    const post = {
      ...POST,
      featured_image: IMAGE_SRC,
      excerpt: 'Why public schools matter for Fair Oaks families.',
    };
    await render(<StoryCard post={post} isAdmin searchQuery="schools" variant="lead" />);

    const article = container.querySelector('article');
    expect(article?.className).toBe('civic-panel group min-w-0 overflow-hidden');

    const grid = article?.firstElementChild as HTMLElement;
    expect(grid.className).toBe('grid min-w-0 lg:grid-cols-12');

    const frame = grid.firstElementChild as HTMLElement;
    expect(frame.className).toBe(
      'relative aspect-[16/10] min-w-0 overflow-hidden border-b border-border lg:col-span-5 lg:aspect-auto lg:min-h-[24rem] lg:border-b-0 lg:border-r'
    );
    const image = frame.querySelector('img');
    expect(image?.getAttribute('src')).toBe(IMAGE_SRC);
    expect(image?.getAttribute('alt')).toBe('');
    expect(image?.getAttribute('sizes')).toBe('(min-width: 1024px) 42vw, 100vw');
    expect(image?.className).toBe(IMAGE_CLASS);

    const column = grid.lastElementChild as HTMLElement;
    expect(column.className).toBe('flex min-w-0 flex-col justify-between p-5 sm:p-7 lg:col-span-7');
    expect(column.textContent).toContain('Lead story');
    expect(column.querySelector('time')?.textContent).toBe('Oct 10, 2026');
    expect(column.querySelector('a[href="/admin/content/101"]')).not.toBeNull();

    const titleLink = column.querySelector('h3 a');
    expect(titleLink?.getAttribute('href')).toBe(`/${post.slug}`);
    expect(titleLink?.className).toBe(
      'rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-surface-card'
    );
    const title = column.querySelector('h3');
    expect(title?.className).toBe(
      'mt-5 text-balance font-display text-3xl font-semibold leading-[1.04] tracking-[-0.035em] text-foreground transition-colors group-hover:text-primary-ink dark:group-hover:text-primary-on-dark sm:text-4xl'
    );

    const excerpt = column.querySelector('p');
    expect(excerpt?.className).toBe(
      'mt-4 max-w-2xl text-pretty text-sm leading-relaxed text-muted-foreground dark:text-ink-on-dark sm:text-base'
    );
    const marks = [...column.querySelectorAll('mark')];
    expect(marks).toHaveLength(2);
    expect(marks.map((mark) => mark.textContent?.toLowerCase())).toEqual(['schools', 'schools']);

    const footer = column.querySelector('[data-testid="story-card-footer"]');
    expect(footer?.getAttribute('data-variant')).toBe('lead');
  });

  it('renders the supporting card layout without optional image, admin edit or excerpt', async () => {
    const post = {
      ...POST,
      excerpt: null,
      featured_image: null,
      published_at: null,
      created_at: 'not-a-date',
    };
    await render(<StoryCard post={post} isAdmin={false} variant="card" />);

    const article = container.querySelector('article');
    expect(article?.className).toBe(
      'civic-panel civic-card-lift group flex min-w-0 flex-col overflow-hidden hover:border-primary/40 dark:hover:border-primary-bright/40'
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('a[href^="/admin"]')).toBeNull();
    expect(container.querySelector('h3 mark')).toBeNull();
    expect(container.querySelector('p')).toBeNull();
    expect(container.querySelector('time')).toBeNull();

    const column = article?.firstElementChild as HTMLElement;
    expect(column.className).toBe('flex min-w-0 flex-1 flex-col justify-between p-5');
    expect(column.querySelector('h3')?.textContent).toBe(post.title);
    expect(column.firstElementChild?.className).toBe('min-w-0 space-y-3');
    expect(
      column.querySelector('[data-testid="story-card-footer"]')?.getAttribute('data-variant')
    ).toBe('card');
    expect(column.textContent).toContain('Read Story');
    expect(column.textContent).toContain('Dispatch');
  });

  it('wires the supporting card image, admin edit and query crop', async () => {
    const post = {
      ...POST,
      featured_image: IMAGE_SRC,
      excerpt: 'Why public schools matter for Fair Oaks families.',
    };
    await render(<StoryCard post={post} isAdmin searchQuery="schools" variant="card" />);

    const article = container.querySelector('article');
    const frame = article?.firstElementChild as HTMLElement;
    expect(frame.className).toBe('relative aspect-[16/9] overflow-hidden border-b border-border');
    const image = frame.querySelector('img');
    expect(image?.getAttribute('sizes')).toBe('(min-width: 768px) 50vw, 100vw');
    expect(image?.className).toBe(IMAGE_CLASS);

    const column = article?.lastElementChild as HTMLElement;
    expect(column.querySelector('a[href="/admin/content/101"]')).not.toBeNull();
    expect(column.querySelector('h3 a')?.getAttribute('href')).toBe(`/${post.slug}`);
    const title = column.querySelector('h3');
    expect(title?.className).toBe(
      'line-clamp-2 font-display text-2xl font-semibold leading-snug tracking-[-0.02em] text-foreground transition-colors group-hover:text-primary-ink dark:group-hover:text-primary-on-dark'
    );
    const excerpt = column.querySelector('p');
    expect(excerpt?.className).toBe(
      'line-clamp-3 text-sm leading-relaxed text-muted-foreground dark:text-ink-on-dark'
    );
    expect(column.querySelectorAll('mark')).toHaveLength(2);
    expect(excerpt?.querySelector('mark')?.textContent?.toLowerCase()).toBe('schools');
  });

  it('applies the variant excerpt widths when a query matches deep in a long excerpt', async () => {
    const post = {
      ...POST,
      excerpt: `${'Community voices fill the hall. '.repeat(8)}schools need support. ${'More details follow here. '.repeat(8)}`,
    };

    await render(<StoryCard post={post} isAdmin={false} searchQuery="schools" variant="card" />);
    const cardExcerpt = container.querySelector('p')?.textContent ?? '';
    expect(cardExcerpt).toContain('schools');

    await render(<StoryCard post={post} isAdmin={false} searchQuery="schools" variant="lead" />);
    const leadExcerpt = container.querySelector('p')?.textContent ?? '';
    expect(leadExcerpt).toContain('schools');
    expect(leadExcerpt.length).toBeGreaterThan(cardExcerpt.length);
  });

  it('keeps the lead column full width without an image and omits an invalid date', async () => {
    const post = {
      ...POST,
      featured_image: null,
      published_at: null,
      created_at: 'not-a-date',
      excerpt: 'A short summary.',
    };
    await render(<StoryCard post={post} isAdmin={false} variant="lead" />);

    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('time')).toBeNull();
    expect(container.querySelector('a[href^="/admin"]')).toBeNull();
    expect(container.querySelector('h3 mark')).toBeNull();

    const column = container.querySelector('article > div > div:last-child') as HTMLElement;
    expect(column.className).toBe(
      'flex min-w-0 flex-col justify-between p-5 sm:p-7 lg:col-span-12'
    );
    expect(column.textContent).toContain('Lead story');
    expect(column.querySelector('p')?.textContent).toBe('A short summary.');
    expect(
      column.querySelector('[data-testid="story-card-footer"]')?.getAttribute('data-variant')
    ).toBe('lead');
  });
});
