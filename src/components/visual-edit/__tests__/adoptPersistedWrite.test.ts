// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { adoptPersistedWrite } from '@/components/visual-edit/adoptPersistedWrite';
import type { VisualEditPersistedWrite } from '@/components/visual-edit/useVisualEditPersist';
import type { VisualContentRow } from '@/types/unified';

const now = '2026-12-09T00:00:00.000Z';

const saved: VisualEditPersistedWrite = {
  body: '<p>Saved body</p>',
  title: 'About',
  slug: 'about',
  featuredImage: 'https://example.test/a.png',
  status: 'publish',
  data: {
    id: 7,
    updatedAt: '2026-12-02T00:00:00Z',
    publishedAt: '2026-12-02T00:00:00Z',
  },
};

describe('adoptPersistedWrite', () => {
  it('moves the saved baseline to the server version, not the requested one', () => {
    const previous = {
      id: 7,
      title: 'About',
      slug: 'about',
      status: 'draft',
      body: '<p>Old</p>',
      updated_at: '2026-12-01T00:00:00Z',
      published_at: null,
    } as VisualContentRow;

    expect(adoptPersistedWrite(previous, saved, now)).toEqual(
      expect.objectContaining({
        id: 7,
        status: 'publish',
        body: '<p>Saved body</p>',
        updated_at: '2026-12-02T00:00:00Z',
        published_at: '2026-12-02T00:00:00Z',
      })
    );
  });

  it('uses the server id for a first save and never invents one', () => {
    expect(adoptPersistedWrite(null, saved, now)).toEqual(
      expect.objectContaining({
        id: 7,
        title: 'About',
        slug: 'about',
        body: '<p>Saved body</p>',
        created_at: now,
      })
    );

    expect(adoptPersistedWrite(null, { ...saved, data: undefined }, now)).toBeNull();
  });
});
