// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import {
  visualEditRowAfterWrite,
  visualEditRowFromSaved,
} from '@/components/visual-edit/visual-edit-row-adoption';
import type { VisualContentRow } from '@/types/unified';

const now = '2026-12-09T00:00:00.000Z';

const previous = {
  id: 7,
  title: 'About',
  slug: 'about',
  excerpt: 'Summary',
  type: 'page',
  status: 'draft',
  body: '<p>Old</p>',
  featured_image: 'https://example.test/a.png',
  metadata: { seo: 'yes' },
  updated_at: '2026-12-01T00:00:00Z',
  created_at: '2026-11-01T00:00:00Z',
  published_at: null,
} as VisualContentRow;

describe('visualEditRowFromSaved', () => {
  it('builds a published first-save row with the shared shape', () => {
    expect(
      visualEditRowFromSaved({
        data: { id: 9, updatedAt: '2026-12-02T00:00:00Z', publishedAt: null },
        title: 'Choir Retreat',
        slug: 'choir-retreat',
        status: 'publish',
        body: '<p>New</p>',
        featuredImage: 'https://example.test/b.png',
        now,
      })
    ).toEqual({
      id: 9,
      title: 'Choir Retreat',
      slug: 'choir-retreat',
      excerpt: null,
      type: 'page',
      status: 'publish',
      body: '<p>New</p>',
      featured_image: 'https://example.test/b.png',
      metadata: {},
      updated_at: '2026-12-02T00:00:00Z',
      created_at: now,
      published_at: now,
    });
  });

  it('keeps a draft first save unpublished and prefers the server publication date', () => {
    expect(
      visualEditRowFromSaved({
        data: { id: 9, updatedAt: '2026-12-02T00:00:00Z', publishedAt: null },
        title: 'Draft',
        slug: 'draft',
        status: 'draft',
        body: '<p>New</p>',
        featuredImage: null,
        now,
      }).published_at
    ).toBeNull();

    expect(
      visualEditRowFromSaved({
        data: {
          id: 9,
          updatedAt: '2026-12-02T00:00:00Z',
          publishedAt: '2026-12-03T00:00:00Z',
        },
        title: 'Published',
        slug: 'published',
        status: 'publish',
        body: '<p>New</p>',
        featuredImage: null,
        now,
      }).published_at
    ).toBe('2026-12-03T00:00:00Z');
  });

  it('calls a now function once for a draft and twice for a publish fallback', () => {
    const draftNow = vi.fn(() => now);
    visualEditRowFromSaved({
      data: { id: 9, updatedAt: '2026-12-02T00:00:00Z', publishedAt: null },
      title: 'Draft',
      slug: 'draft',
      status: 'draft',
      body: '<p>New</p>',
      featuredImage: null,
      now: draftNow,
    });
    expect(draftNow).toHaveBeenCalledTimes(1);

    const publishNow = vi.fn(() => now);
    visualEditRowFromSaved({
      data: { id: 9, updatedAt: '2026-12-02T00:00:00Z', publishedAt: null },
      title: 'Published',
      slug: 'published',
      status: 'publish',
      body: '<p>New</p>',
      featuredImage: null,
      now: publishNow,
    });
    expect(publishNow).toHaveBeenCalledTimes(2);
  });
});

describe('visualEditRowAfterWrite', () => {
  it('patches only the supplied fields and adopts the server version', () => {
    expect(
      visualEditRowAfterWrite(
        previous,
        {
          title: 'About Us',
          slug: 'about-us',
          status: 'publish',
          body: '<p>Saved</p>',
          featuredImage: null,
          updatedAt: '2026-12-02T00:00:00Z',
          publishedAt: '2026-12-02T00:00:00Z',
        },
        { now, publishFallback: true }
      )
    ).toEqual({
      ...previous,
      title: 'About Us',
      slug: 'about-us',
      status: 'publish',
      body: '<p>Saved</p>',
      featured_image: null,
      updated_at: '2026-12-02T00:00:00Z',
      published_at: '2026-12-02T00:00:00Z',
    });
  });

  it('keeps the previous version when the server sends none, unless fallback is disabled', () => {
    expect(
      visualEditRowAfterWrite(previous, { body: '<p>Saved</p>', updatedAt: null }, { now })
        .updated_at
    ).toBe(previous.updated_at);

    expect(
      visualEditRowAfterWrite(
        previous,
        { body: '<p>Saved</p>', updatedAt: null },
        { now, updatedAtFallback: false }
      ).updated_at
    ).toBeNull();
  });

  it('fills a missing publication date only when publish fallback is enabled', () => {
    const publishNow = vi.fn(() => now);
    expect(
      visualEditRowAfterWrite(
        previous,
        { status: 'publish', publishedAt: null },
        { now: publishNow, publishFallback: true }
      ).published_at
    ).toBe(now);
    expect(publishNow).toHaveBeenCalledTimes(1);

    const keepNow = vi.fn(() => now);
    expect(
      visualEditRowAfterWrite(
        previous,
        { status: 'publish', publishedAt: null },
        { now: keepNow, publishFallback: false }
      ).published_at
    ).toBeNull();
    expect(keepNow).not.toHaveBeenCalled();

    expect(
      visualEditRowAfterWrite(
        previous,
        { status: 'draft', publishedAt: null },
        { now: publishNow, publishFallback: true }
      ).published_at
    ).toBeNull();
  });
});
