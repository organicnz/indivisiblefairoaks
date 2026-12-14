// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NewsPage from '@/app/news/page';
import type { NewsletterRow } from '@/lib/queries/civic';

const getPublishedPosts = vi.hoisted(() => vi.fn());
const getDataPoints = vi.hoisted(() => vi.fn());
const getNewsletters = vi.hoisted(() => vi.fn());

vi.mock('@/lib/queries/content', () => ({ getPublishedPosts }));
vi.mock('@/lib/queries/civic', () => ({ getDataPoints, getNewsletters }));
vi.mock('@/components/news/NewsMasthead', () => ({ NewsMasthead: () => null }));
vi.mock('@/components/news/NationalResources', () => ({ NationalResources: () => null }));
vi.mock('@/components/ui/ActionAlertsSubscription', () => ({
  ActionAlertsSubscription: () => null,
}));
vi.mock('@/components/ui/InteractivePostsList', () => ({ InteractivePostsList: () => null }));
vi.mock('@/components/ui/MeetingMaterials', () => ({ MeetingMaterials: () => null }));

// The callout has its own tests. This mock exposes the prop the page computed,
// which is the wiring this test owns.
vi.mock('@/components/news/NewslettersCallout', () => ({
  NewslettersCallout: ({ latest }: { latest: { slug: string; title: string } | null }) => (
    <div data-testid="featured-bulletin">{latest ? `${latest.slug}:${latest.title}` : 'none'}</div>
  ),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const bulletin = (slug: string, title: string, publishedAt: string | null): NewsletterRow => ({
  slug,
  title,
  date_label: 'July 2026',
  description: 'A chapter bulletin.',
  body: '<p>Full issue</p>',
  pdf_url: null,
  archive_url: null,
  topics: [],
  sort_order: 10,
  published_at: publishedAt,
});

describe('NewsPage', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    getPublishedPosts.mockResolvedValue([]);
    getDataPoints.mockResolvedValue({});
    getNewsletters.mockResolvedValue([]);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.clearAllMocks();
  });

  it('passes the newest published bulletin to the callout', async () => {
    getNewsletters.mockResolvedValue([
      bulletin('june-bulletin', 'June bulletin', '2026-06-01T00:00:00.000Z'),
      bulletin('july-bulletin', 'July bulletin', '2026-07-01T00:00:00.000Z'),
    ]);

    const page = await NewsPage();
    await act(async () => {
      root.render(page);
    });

    expect(container.querySelector('[data-testid="featured-bulletin"]')?.textContent).toBe(
      'july-bulletin:July bulletin'
    );
  });

  it('passes null when the chapter has no bulletin yet', async () => {
    const page = await NewsPage();
    await act(async () => {
      root.render(page);
    });

    expect(container.querySelector('[data-testid="featured-bulletin"]')?.textContent).toBe('none');
  });
});
