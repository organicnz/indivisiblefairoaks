// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { MAX_BODY_BYTES } from '@/lib/content';
import { contentSchema, parseContentInput } from '@/lib/content-admin-schema';

const base = {
  title: 'Town hall recap',
  slug: 'town-hall-recap',
};

describe('content admin schema', () => {
  it('applies defaults for type, status, body and metadata', () => {
    const parsed = contentSchema.parse(base);
    expect(parsed).toMatchObject({
      title: 'Town hall recap',
      slug: 'town-hall-recap',
      type: 'page',
      status: 'draft',
      body: '',
      metadata: {},
    });
  });

  it('rejects invalid slugs, titles, URLs and timestamps with their field messages', () => {
    expect(contentSchema.safeParse({ ...base, slug: 'Not A Slug' }).success).toBe(false);
    expect(contentSchema.safeParse({ title: '   ', slug: 'ok' }).error?.issues[0]?.message).toBe(
      'Title is required'
    );
    expect(
      contentSchema.safeParse({ ...base, featuredImage: 'not-a-url' }).error?.issues[0]?.message
    ).toBe('Featured image must be a full URL');
    expect(
      contentSchema.safeParse({ ...base, publishedAt: 'tomorrow' }).error?.issues[0]?.message
    ).toBeTruthy();
  });

  it('keeps the excerpt grapheme ceiling and expected-updated guard', () => {
    expect(contentSchema.safeParse({ ...base, excerpt: '😀'.repeat(401) }).success).toBe(false);
    expect(contentSchema.parse({ ...base, expectedUpdatedAt: null }).expectedUpdatedAt).toBeNull();
    expect(
      contentSchema.parse({ ...base, expectedUpdatedAt: '2026-05-01T09:00:00.000Z' })
        .expectedUpdatedAt
    ).toBe('2026-05-01T09:00:00.000Z');
  });

  it('parses through the shared path and reports the measured oversized body', () => {
    const tooLarge = parseContentInput({
      ...base,
      type: 'post',
      body: 'x'.repeat(MAX_BODY_BYTES + 1),
    });
    expect(tooLarge.ok).toBe(false);
    if (!tooLarge.ok) {
      expect(tooLarge.error).toContain('This post is too large to save');
      expect(tooLarge.error).toContain(String(MAX_BODY_BYTES + 1));
    }

    const invalid = parseContentInput({ ...base, slug: 'Bad Slug' });
    expect(invalid).toEqual({
      ok: false,
      error:
        'Use lowercase letters, numbers and single hyphens — no spaces, underscores or accents',
    });

    const valid = parseContentInput({ ...base, body: '<p>Hello</p>' });
    expect(valid.ok).toBe(true);
    if (valid.ok) expect(valid.data.body).toBe('<p>Hello</p>');
  });
});
