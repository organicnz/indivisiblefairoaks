// @vitest-environment jsdom-same-realm
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { LeadStory } from '@/components/news/LeadStory';
import { PostCard } from '@/components/news/PostCard';
import type { PublishedPostSummary } from '@/lib/queries/content';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const POST: PublishedPostSummary = {
  id: 101,
  title: 'Why Fair Oaks Needs Strong Public Schools',
  slug: 'fair-oaks-public-schools',
  excerpt: 'A deep look at local school board policies and community funding.',
  featured_image: null,
  published_at: '2026-10-10T12:00:00Z',
  created_at: '2026-10-09T10:00:00Z',
};

/**
 * The two post-card surfaces now render the same footer component. These tests
 * exercise the consumers, not the component in isolation, so a surface that
 * quietly grows its own footer again fails here.
 */
describe('StoryCardFooter consumers', () => {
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

  const footer = () => {
    const elements = container.querySelectorAll<HTMLElement>('[data-testid="story-card-footer"]');
    expect(elements).toHaveLength(1);
    return elements[0];
  };

  const expectTag = (tag: string) => {
    const tagElement = [...footer().querySelectorAll('span')].find(
      (span) => span.textContent === tag
    );
    expect(tagElement).toBeDefined();
  };

  it('renders the card footer through PostCard', async () => {
    await render(<PostCard post={POST} isAdmin={false} />);

    expect(footer().getAttribute('data-variant')).toBe('card');
    const link = footer().querySelector<HTMLAnchorElement>('a');
    if (!link) throw new Error('Card footer link did not render');
    expect(link.textContent).toBe('Read Story');
    expect(link.getAttribute('href')).toBe(`/${POST.slug}`);
    expect(link.querySelector('svg')).not.toBeNull();
    expectTag('Dispatch');
  });

  it('renders the lead footer through LeadStory', async () => {
    await render(<LeadStory post={POST} isAdmin={false} />);

    expect(footer().getAttribute('data-variant')).toBe('lead');
    const link = footer().querySelector<HTMLAnchorElement>('a');
    if (!link) throw new Error('Lead footer link did not render');
    expect(link.textContent).toBe('Read the full story');
    expect(link.getAttribute('href')).toBe(`/${POST.slug}`);
    expect(link.querySelector('svg')).not.toBeNull();
    expectTag('Chapter dispatch');
    expect(container.textContent).toContain('Lead story');
  });
});
