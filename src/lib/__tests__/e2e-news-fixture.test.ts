// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  E2E_NEWS_FIXTURE_GRID_POST,
  E2E_NEWS_FIXTURE_LEAD_POST,
  E2E_NEWS_FIXTURE_POSTS,
  findE2ENewsFixtureContent,
  withE2ENewsFixtures,
} from '@/lib/e2e-news-fixture';
import type { PublishedPostSummary } from '@/lib/queries/content';

const realPost: PublishedPostSummary = {
  id: 12,
  title: 'Real chapter dispatch',
  slug: 'real-chapter-dispatch',
  excerpt: 'A published story.',
  featured_image: null,
  published_at: '2026-10-01T12:00:00.000Z',
  created_at: '2026-10-01T10:00:00.000Z',
};

describe('E2E news fixtures', () => {
  it('returns the original list outside an E2E build', () => {
    const posts = [realPost];
    expect(withE2ENewsFixtures(posts, false)).toBe(posts);
  });

  it('prepends the lead and grid stories once in an E2E build', () => {
    expect(withE2ENewsFixtures([realPost], true)).toEqual([...E2E_NEWS_FIXTURE_POSTS, realPost]);
    expect(withE2ENewsFixtures([...E2E_NEWS_FIXTURE_POSTS, realPost], true)).toEqual([
      ...E2E_NEWS_FIXTURE_POSTS,
      realPost,
    ]);
  });

  it('serves the matching fixture article only by its fixture slug', () => {
    expect(findE2ENewsFixtureContent(E2E_NEWS_FIXTURE_LEAD_POST.slug)).toMatchObject({
      title: E2E_NEWS_FIXTURE_LEAD_POST.title,
      type: 'post',
      status: 'publish',
      body: `<p>${E2E_NEWS_FIXTURE_LEAD_POST.excerpt}</p>`,
    });
    expect(findE2ENewsFixtureContent(E2E_NEWS_FIXTURE_GRID_POST.slug)).toMatchObject({
      title: E2E_NEWS_FIXTURE_GRID_POST.title,
      type: 'post',
      status: 'publish',
    });
    expect(findE2ENewsFixtureContent('about-us')).toBeNull();
  });
});
