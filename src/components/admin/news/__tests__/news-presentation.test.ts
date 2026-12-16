// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { newsPresentation } from '@/components/admin/news/news-presentation';
import type { ContentListRow } from '@/lib/actions/content';

const NOW = Date.parse('2026-10-15T12:00:00.000Z');

function row(overrides: Partial<ContentListRow> = {}): ContentListRow {
  return {
    id: 7,
    title: 'Chapter dispatch',
    slug: 'chapter-dispatch',
    excerpt: 'A dispatch from the chapter.',
    type: 'post',
    status: 'publish',
    published_at: '2026-10-15T12:00:00.000Z',
    featured_image: null,
    updated_at: '2026-10-14T20:00:00.000Z',
    created_at: '2026-10-01T12:00:00.000Z',
    ...overrides,
  };
}

describe('newsPresentation', () => {
  it('shows a draft as updated, using Pacific short dates and no public link', () => {
    const draft = newsPresentation(
      row({ status: 'draft', updated_at: '2026-10-10T02:00:00.000Z' }),
      NOW
    );

    expect(draft).toEqual({
      label: 'Draft',
      badge: 'border-border bg-surface-muted text-foreground',
      publicHref: null,
      dateText: 'Updated Oct 9, 2026',
      dateTime: '2026-10-10T02:00:00.000Z',
    });
  });

  it('shows No date for missing or invalid draft timestamps', () => {
    expect(newsPresentation(row({ status: 'draft', updated_at: null }), NOW)).toMatchObject({
      dateText: 'Updated No date',
      dateTime: null,
    });
    expect(newsPresentation(row({ status: 'draft', updated_at: undefined }), NOW)).toMatchObject({
      dateText: 'Updated No date',
      dateTime: undefined,
    });
    expect(newsPresentation(row({ status: 'draft', updated_at: '' }), NOW)).toMatchObject({
      dateText: 'Updated No date',
      dateTime: '',
    });
    expect(newsPresentation(row({ status: 'draft', updated_at: 'not-a-date' }), NOW)).toMatchObject(
      {
        dateText: 'Updated No date',
        dateTime: 'not-a-date',
      }
    );
    expect(newsPresentation(row({ status: null, updated_at: null }), NOW)).toMatchObject({
      label: 'Draft',
      dateText: 'Updated No date',
    });
  });

  it('marks a future published_at as scheduled with the Pacific date and no public link', () => {
    const scheduled = newsPresentation(
      row({ published_at: '2026-10-16T02:00:00.000Z', updated_at: null }),
      NOW
    );

    expect(scheduled).toEqual({
      label: 'Scheduled',
      badge:
        'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200',
      publicHref: null,
      dateText: 'Scheduled for Oct 15, 2026',
      dateTime: '2026-10-16T02:00:00.000Z',
    });
  });

  it('treats an invalid published_at as published with No date', () => {
    const published = newsPresentation(row({ published_at: 'not-a-date' }), NOW);

    expect(published).toMatchObject({
      label: 'Published',
      publicHref: '/chapter-dispatch',
      dateText: 'Published No date',
      dateTime: 'not-a-date',
    });
  });

  it('publishes exactly at now rather than scheduling it', () => {
    const published = newsPresentation(
      row({ published_at: '2026-10-15T12:00:00.000Z', updated_at: null }),
      NOW
    );

    expect(published).toMatchObject({
      label: 'Published',
      publicHref: '/chapter-dispatch',
      dateText: 'Published Oct 15, 2026',
      dateTime: '2026-10-15T12:00:00.000Z',
    });
  });

  it('falls back to updated_at when published_at is missing', () => {
    const published = newsPresentation(
      row({ published_at: null, updated_at: '2026-10-14T20:00:00.000Z' }),
      NOW
    );

    expect(published).toMatchObject({
      label: 'Published',
      dateText: 'Published Oct 14, 2026',
      dateTime: '2026-10-14T20:00:00.000Z',
    });
  });

  it('uses No date when both publication timestamps are absent, including an empty published_at', () => {
    expect(newsPresentation(row({ published_at: null, updated_at: null }), NOW)).toMatchObject({
      dateText: 'Published No date',
      dateTime: null,
    });
    expect(
      newsPresentation(row({ published_at: null, updated_at: 'not-a-date' }), NOW)
    ).toMatchObject({
      dateText: 'Published No date',
      dateTime: 'not-a-date',
    });
    expect(
      newsPresentation(row({ published_at: '', updated_at: '2026-10-14T20:00:00.000Z' }), NOW)
    ).toMatchObject({
      dateText: 'Published No date',
      dateTime: '',
    });
  });
});
