// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { CONTENT_TYPES, type ContentType } from '@/lib/content';
import { CONTENT_TYPE_MODULES, CONTENT_TYPE_VALUES, contentTypeModule } from '@/lib/content-types';

describe('content type modules', () => {
  it('registers every value exactly once', () => {
    expect(CONTENT_TYPES).toEqual(CONTENT_TYPE_VALUES);
    expect(Object.keys(CONTENT_TYPE_MODULES).sort()).toEqual([...CONTENT_TYPE_VALUES].sort());

    for (const type of CONTENT_TYPE_VALUES) {
      expect(CONTENT_TYPE_MODULES[type].type).toBe(type);
      expect(CONTENT_TYPE_MODULES[type].adminLabel.length).toBeGreaterThan(0);
      expect(CONTENT_TYPE_MODULES[type].badgeLabel.length).toBeGreaterThan(0);
      expect(CONTENT_TYPE_MODULES[type].badgeClassName.length).toBeGreaterThan(0);
      expect(CONTENT_TYPE_MODULES[type].singular.length).toBeGreaterThan(0);
    }
  });

  it('keeps the blog and news feed on one post module', () => {
    const post = contentTypeModule('post');

    expect(post.adminLabel).toBe('Blog / news post');
    expect(post.badgeLabel).toBe('Post');
    expect(post.singular).toBe('post');
    expect(post.article).toBe(true);
    expect(post.showPublishedDate).toBe(true);
    expect(post.showBackLink).toBe(true);
    expect(post.priorityHero).toBe(true);
  });

  it('keeps non-article types out of article metadata and the news back link', () => {
    for (const type of ['page', 'action', 'event'] as const) {
      const module = contentTypeModule(type);
      expect(module.article).toBe(false);
      expect(module.showPublishedDate).toBe(false);
      expect(module.showBackLink).toBe(false);
      expect(module.priorityHero).toBe(false);
    }
  });

  it('falls back to the page module for an unknown database value', () => {
    const legacy = contentTypeModule('unexpected' as ContentType);
    expect(legacy.type).toBe('page');
    expect(legacy.adminLabel).toBe('Page');
  });
});
