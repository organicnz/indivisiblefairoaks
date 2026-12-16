// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  visualEditContentPayload,
  visualEditFallbackSlug,
  visualEditFallbackTitle,
  visualEditRootSlug,
} from '@/components/visual-edit/visual-edit-document-mapping';
import type { VisualContentRow } from '@/types/unified';

describe('visualEditRootSlug', () => {
  it.each([
    ['/', 'home'],
    ['', 'home'],
    ['/about', null],
    ['/Choir Retreat', null],
  ])('maps %j to %j', (pathname, expected) => {
    expect(visualEditRootSlug(pathname)).toBe(expected);
  });
});

describe('visualEditFallbackSlug', () => {
  it.each([
    ['/', 'home'],
    ['', 'home'],
    ['/about', 'about'],
    ['/Choir Retreat', 'choir-retreat'],
    ['/foo/bar', 'foo-bar'],
    ['/A--B', 'a--b'],
    ['/foo_bar?x=1', 'foo-bar-x-1'],
  ])('maps %j to %j', (pathname, expected) => {
    expect(visualEditFallbackSlug(pathname)).toBe(expected);
  });
});

describe('visualEditFallbackTitle', () => {
  it.each([
    ['choir-retreat', 'Choir Retreat'],
    ['home', 'Home'],
    ['fall-2026', 'Fall 2026'],
    ['foo--bar', 'Foo  Bar'],
  ])('humanizes %j to %j', (slug, expected) => {
    expect(visualEditFallbackTitle(slug)).toBe(expected);
  });
});

describe('visualEditContentPayload', () => {
  const row = {
    id: 7,
    title: 'About',
    slug: 'about',
    excerpt: 'Summary',
    type: 'post',
    status: 'publish',
    body: '<p>Old</p>',
    featured_image: 'https://example.test/a.png',
    metadata: { seo: 'yes' },
    updated_at: '2026-12-01T00:00:00Z',
    created_at: '2026-11-01T00:00:00Z',
    published_at: '2026-12-01T00:00:00Z',
  } as VisualContentRow;

  it('builds the shared page-write payload from an existing row in stable key order', () => {
    const payload = visualEditContentPayload({
      row,
      title: 'About',
      slug: 'about',
      status: 'publish',
      body: '<p>New</p>',
      featuredImage: 'https://example.test/a.png',
    });

    expect(payload).toEqual({
      id: 7,
      title: 'About',
      slug: 'about',
      excerpt: 'Summary',
      type: 'post',
      status: 'publish',
      body: '<p>New</p>',
      featuredImage: 'https://example.test/a.png',
      publishedAt: '2026-12-01T00:00:00Z',
      expectedUpdatedAt: '2026-12-01T00:00:00Z',
      metadata: { seo: 'yes' },
    });
    expect(Object.keys(payload)).toEqual([
      'id',
      'title',
      'slug',
      'excerpt',
      'type',
      'status',
      'body',
      'featuredImage',
      'publishedAt',
      'expectedUpdatedAt',
      'metadata',
    ]);
  });

  it('uses new-page defaults when there is no row', () => {
    expect(
      visualEditContentPayload({
        row: null,
        title: 'Choir Retreat',
        slug: 'choir-retreat',
        status: 'draft',
        body: '<p>New</p>',
        featuredImage: null,
      })
    ).toEqual({
      id: undefined,
      title: 'Choir Retreat',
      slug: 'choir-retreat',
      excerpt: null,
      type: 'page',
      status: 'draft',
      body: '<p>New</p>',
      featuredImage: null,
      publishedAt: undefined,
      expectedUpdatedAt: undefined,
      metadata: {},
    });
  });

  it('normalizes empty row fields with the existing fallback rules', () => {
    const payload = visualEditContentPayload({
      row: { ...row, excerpt: '', type: '', metadata: undefined } as unknown as VisualContentRow,
      title: 'About',
      slug: 'about',
      status: 'draft',
      body: '<p>New</p>',
      featuredImage: null,
    });

    expect(payload.excerpt).toBeNull();
    expect(payload.type).toBe('page');
    expect(payload.metadata).toEqual({});
  });
});
