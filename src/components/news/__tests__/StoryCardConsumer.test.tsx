// @vitest-environment jsdom-same-realm
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeadStory } from '@/components/news/LeadStory';
import { PostCard } from '@/components/news/PostCard';
import { CARD_POST as POST } from '@/lib/__tests__/fixtures/card-fixtures';
import type { PublishedPostSummary } from '@/lib/queries/content';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock('next/image', () => ({
  default: (props: { src?: string; alt?: string; className?: string; sizes?: string }) => {
    const { src, alt, className, sizes } = props;
    return createElement('img', { src, alt, className, sizes });
  },
}));

const IMAGE_SRC = 'https://example.test/story.jpg';

type Branch = {
  name: string;
  post: PublishedPostSummary;
  isAdmin: boolean;
  searchQuery?: string;
  image: boolean;
  admin: boolean;
  titleMark: boolean;
  excerpt: boolean;
  excerptMark: boolean;
};

const BRANCHES: Branch[] = [
  {
    name: 'all optional fields',
    post: {
      ...POST,
      featured_image: IMAGE_SRC,
      excerpt: 'Why public schools matter for Fair Oaks families.',
    },
    isAdmin: true,
    searchQuery: 'schools',
    image: true,
    admin: true,
    titleMark: true,
    excerpt: true,
    excerptMark: true,
  },
  {
    name: 'no optional fields',
    post: { ...POST, featured_image: null, excerpt: null },
    isAdmin: false,
    image: false,
    admin: false,
    titleMark: false,
    excerpt: false,
    excerptMark: false,
  },
  {
    name: 'image only',
    post: { ...POST, featured_image: IMAGE_SRC, excerpt: null },
    isAdmin: false,
    image: true,
    admin: false,
    titleMark: false,
    excerpt: false,
    excerptMark: false,
  },
  {
    name: 'admin edit only',
    post: { ...POST, featured_image: null, excerpt: null },
    isAdmin: true,
    image: false,
    admin: true,
    titleMark: false,
    excerpt: false,
    excerptMark: false,
  },
  {
    name: 'search query only',
    post: { ...POST, featured_image: null, excerpt: null },
    isAdmin: false,
    searchQuery: 'schools',
    image: false,
    admin: false,
    titleMark: true,
    excerpt: false,
    excerptMark: false,
  },
  {
    name: 'excerpt only',
    post: { ...POST, featured_image: null, excerpt: 'A short summary.' },
    isAdmin: false,
    image: false,
    admin: false,
    titleMark: false,
    excerpt: true,
    excerptMark: false,
  },
];

/**
 * PostCard and LeadStory are the two public story-card surfaces. They now
 * delegate to StoryCard; this matrix toggles each optional prop independently
 * so a consumer cannot accidentally gate one prop on another.
 */
describe('StoryCard consumers', () => {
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

  const consumers = [
    {
      name: 'PostCard',
      variant: 'card',
      render: (branch: Branch) => (
        <PostCard post={branch.post} isAdmin={branch.isAdmin} searchQuery={branch.searchQuery} />
      ),
    },
    {
      name: 'LeadStory',
      variant: 'lead',
      render: (branch: Branch) => (
        <LeadStory post={branch.post} isAdmin={branch.isAdmin} searchQuery={branch.searchQuery} />
      ),
    },
  ] as const;

  for (const consumer of consumers) {
    describe(consumer.name, () => {
      for (const branch of BRANCHES) {
        it(`wires ${branch.name}`, async () => {
          await render(consumer.render(branch));

          const article = container.querySelector('article');
          expect(article?.className).toContain(
            consumer.variant === 'lead' ? 'civic-panel group min-w-0' : 'civic-card-lift'
          );
          expect(container.textContent?.includes('Lead story')).toBe(consumer.variant === 'lead');

          const image = container.querySelector('img');
          if (branch.image) {
            expect(image?.getAttribute('src')).toBe(IMAGE_SRC);
            expect(image?.parentElement?.className).toContain(
              consumer.variant === 'lead' ? 'aspect-[16/10]' : 'aspect-[16/9]'
            );
          } else {
            expect(image).toBeNull();
          }

          const adminLink = container.querySelector('a[href="/admin/content/101"]');
          if (branch.admin) {
            expect(adminLink).not.toBeNull();
          } else {
            expect(adminLink).toBeNull();
          }

          expect(container.querySelector('h3 a')?.getAttribute('href')).toBe(
            `/${branch.post.slug}`
          );
          expect(container.querySelector('h3 mark') !== null).toBe(branch.titleMark);

          const excerpt = container.querySelector('h3 + p');
          if (branch.excerpt) {
            expect(excerpt?.textContent).toBe(branch.post.excerpt);
            expect(excerpt?.querySelector('mark') !== null).toBe(branch.excerptMark);
          } else {
            expect(excerpt).toBeNull();
          }

          expect(container.querySelector('time')?.textContent).toBe('Oct 10, 2026');
          const footer = container.querySelector('[data-testid="story-card-footer"]');
          expect(footer?.getAttribute('data-variant')).toBe(consumer.variant);
          expect(footer?.querySelector('a')?.getAttribute('href')).toBe(`/${branch.post.slug}`);
        });
      }
    });
  }
});
