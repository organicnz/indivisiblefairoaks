import type { Database } from '@/types/supabase';
import type { PublishedPostSummary } from './queries/content';

type ContentRow = Database['public']['Tables']['content']['Row'];

/**
 * Browser-only fixture archive stories.
 *
 * The shared E2E Supabase project has no visible published posts, so `/news`
 * renders only its empty state there. `/news` adds these two stories only in
 * `NEXT_E2E_BUILD`, which gives the real `LeadStory` and `PostCard` markup a
 * browser test target without changing production reads or the news feeds.
 */
export const E2E_NEWS_FIXTURE_LEAD_POST: PublishedPostSummary = {
  id: -1,
  title: 'E2E News Fixture: Lead Dispatch',
  slug: 'e2e-news-fixture-lead',
  excerpt: 'Browser-only lead story used to cover the news archive share action.',
  featured_image: null,
  published_at: '2026-10-20T12:00:00.000Z',
  created_at: '2026-10-20T10:00:00.000Z',
};

export const E2E_NEWS_FIXTURE_GRID_POST: PublishedPostSummary = {
  id: -2,
  title: 'E2E News Fixture: Grid Dispatch',
  slug: 'e2e-news-fixture-grid',
  excerpt: 'Browser-only grid story used to cover the news archive share action.',
  featured_image: null,
  published_at: '2026-10-12T12:00:00.000Z',
  created_at: '2026-10-12T10:00:00.000Z',
};

export const E2E_NEWS_FIXTURE_POSTS = [
  E2E_NEWS_FIXTURE_LEAD_POST,
  E2E_NEWS_FIXTURE_GRID_POST,
] as const;

function fixtureContent(post: PublishedPostSummary): ContentRow {
  return {
    id: post.id,
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt,
    body: `<p>${post.excerpt ?? ''}</p>`,
    featured_image: post.featured_image,
    metadata: { meta_title: post.title, meta_description: post.excerpt },
    published_at: post.published_at,
    created_at: post.created_at,
    updated_at: post.created_at,
    status: 'publish',
    type: 'post',
    search_vector: null,
  };
}

const FIXTURE_CONTENT_BY_SLUG = new Map(
  E2E_NEWS_FIXTURE_POSTS.map((post) => [post.slug, fixtureContent(post)])
);

/** The public `/[slug]` fixture article, available only in E2E builds. */
export function findE2ENewsFixtureContent(slug: string): ContentRow | null {
  return FIXTURE_CONTENT_BY_SLUG.get(slug) ?? null;
}

export function withE2ENewsFixtures(
  posts: PublishedPostSummary[],
  isE2EBuild: boolean
): PublishedPostSummary[] {
  if (!isE2EBuild) return posts;
  const fixtureIds = new Set(E2E_NEWS_FIXTURE_POSTS.map((post) => post.id));
  const fixtureSlugs = new Set(E2E_NEWS_FIXTURE_POSTS.map((post) => post.slug));
  return [
    ...E2E_NEWS_FIXTURE_POSTS,
    ...posts.filter((post) => !fixtureIds.has(post.id) && !fixtureSlugs.has(post.slug)),
  ];
}
