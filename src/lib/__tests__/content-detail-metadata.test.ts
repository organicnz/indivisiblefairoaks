// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const getPublishedContent = vi.hoisted(() => vi.fn());
const getAllPublishedSlugs = vi.hoisted(() => vi.fn());

vi.mock('@/lib/queries/content', () => ({ getPublishedContent, getAllPublishedSlugs }));
vi.mock('@/lib/queries/civic', () => ({ getDataPoints: vi.fn() }));

import { generateMetadata } from '@/app/[slug]/page';

/**
 * The public detail route is the other consumer of `ContentTypeModule.reader`.
 * The preview tests prove the shared renderer's date, back link and hero, but
 * the route still has to emit the matching Article metadata. This pins that
 * post rows are articles and page rows are websites.
 */
describe('content detail metadata', () => {
  const row = {
    title: 'March chapter meeting',
    body: '<p>Doors at nine.</p>',
    type: 'post',
    featured_image: null,
    metadata: {},
    created_at: '2026-03-02T12:00:00.000Z',
    updated_at: '2026-03-03T12:00:00.000Z',
  };

  beforeEach(() => {
    getPublishedContent.mockReset();
  });

  it('emits Article metadata for a post', async () => {
    getPublishedContent.mockResolvedValue(row);

    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: 'march-chapter-meeting' }),
    });

    expect(metadata.openGraph).toMatchObject({
      type: 'article',
      publishedTime: row.created_at,
      modifiedTime: row.updated_at,
    });
  });

  it('emits website metadata for a page', async () => {
    getPublishedContent.mockResolvedValue({ ...row, type: 'page' });

    const metadata = await generateMetadata({
      params: Promise.resolve({ slug: 'about' }),
    });

    const openGraph = metadata.openGraph as { type?: string; publishedTime?: string };
    expect(openGraph.type).toBe('website');
    expect('publishedTime' in openGraph).toBe(false);
  });
});
