// @vitest-environment jsdom-same-realm
import type { FormEvent } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveVisualEditPageSettings } from '@/components/visual-edit/saveVisualEditPageSettings';
import type { VisualEditPageDialogsScope } from '@/components/visual-edit/useVisualEditPageDialogs';
import type { Block } from '@/lib/blocks';
import type { VisualContentRow } from '@/types/unified';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

const block: Block = { id: 'block-1', type: 'paragraph', html: 'Hello' };
const event = { preventDefault: vi.fn() } as unknown as FormEvent;

function makeScope(
  overrides: {
    contentRow?: VisualContentRow | null;
    pageTitle?: string;
    pageSlug?: string;
    pageStatus?: 'publish' | 'draft';
    pageFeaturedImage?: string;
    documentSlug?: string | null;
    pathname?: string;
    activeRegionId?: string | null;
  } = {}
) {
  let update: ((previous: VisualContentRow | null) => VisualContentRow | null) | undefined;
  const saveContent = vi.fn(async () => ({
    success: true as const,
    data: { id: 9, updatedAt: '2026-12-02T00:00:00Z', publishedAt: null },
  }));
  const scope = {
    document: {
      contentRow: overrides.contentRow ?? null,
      activeRegionId: overrides.activeRegionId ?? null,
      pageTitle: overrides.pageTitle ?? 'Choir Retreat',
      pageSlug: overrides.pageSlug ?? '',
      pageStatus: overrides.pageStatus ?? 'draft',
      pageFeaturedImage: overrides.pageFeaturedImage ?? '',
      documentSlug: overrides.documentSlug ?? null,
      pathname: overrides.pathname ?? '/Choir Retreat',
      draftScope: 'page:/Choir Retreat',
      blocksRef: { current: [block] },
      documentReadRefusal: () => null,
      describeUnsaveableDocument: () => null,
      setContentRow: vi.fn(
        (next: (previous: VisualContentRow | null) => VisualContentRow | null) => {
          update = next;
        }
      ),
      setSavedBody: vi.fn(),
      setRecoveredDraft: vi.fn(),
    },
    sessions: {
      inlineSessionRef: { current: null },
      imageSessionRef: { current: null },
      composerOpen: () => false,
      dirtyRef: { current: false },
    },
    revisions: {
      contentId: null,
      setOpen: vi.fn(),
      setContentId: vi.fn(),
      setLoading: vi.fn(),
      setRevisions: vi.fn(),
    },
    persist: {
      setSavingBackend: vi.fn(),
      saveContent,
      loadApi: {} as VisualEditPageDialogsScope['persist']['loadApi'],
      refresh: vi.fn(),
    },
    setSettingsOpen: vi.fn(),
    refuseOpenDraftReplacement: () => false,
    clearDraft: vi.fn(),
  } as VisualEditPageDialogsScope;
  return { scope, saveContent, update: () => update };
}

describe('saveVisualEditPageSettings', () => {
  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
  });

  it.each([
    ['/', 'home'],
    ['/Choir Retreat', 'choir-retreat'],
  ])('falls back to %s -> %s when the document has no slug', async (pathname, expectedSlug) => {
    const { scope, saveContent, update } = makeScope({ pathname });

    await saveVisualEditPageSettings(scope, event);

    expect(saveContent).toHaveBeenCalledWith(
      expect.objectContaining({
        id: undefined,
        title: 'Choir Retreat',
        slug: expectedSlug,
        excerpt: null,
        type: 'page',
        status: 'draft',
        body: expect.any(String),
        featuredImage: null,
        publishedAt: undefined,
        expectedUpdatedAt: undefined,
        metadata: {},
      }),
      undefined
    );
    expect(update()?.(null)).toEqual(
      expect.objectContaining({
        id: 9,
        title: 'Choir Retreat',
        slug: expectedSlug,
        excerpt: null,
        type: 'page',
        status: 'draft',
        body: expect.any(String),
        featured_image: null,
        metadata: {},
        updated_at: '2026-12-02T00:00:00Z',
        created_at: expect.any(String),
        published_at: null,
      })
    );
    expect(toast.success).toHaveBeenCalledWith('Page settings saved to Supabase');
  });

  it('uses the saved row defaults and page slug before the pathname fallback', async () => {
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
    const { scope, saveContent, update } = makeScope({
      contentRow: row,
      pageTitle: 'About',
      pageSlug: 'about',
      pageStatus: 'publish',
      pageFeaturedImage: 'https://example.test/b.png',
      documentSlug: 'other',
      pathname: '/ignored',
    });

    await saveVisualEditPageSettings(scope, event);

    expect(saveContent).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 7,
        title: 'About',
        slug: 'about',
        excerpt: 'Summary',
        type: 'post',
        status: 'publish',
        featuredImage: 'https://example.test/b.png',
        publishedAt: '2026-12-01T00:00:00Z',
        expectedUpdatedAt: '2026-12-01T00:00:00Z',
        metadata: { seo: 'yes' },
      }),
      undefined
    );
    expect(update()?.(row)).toEqual(
      expect.objectContaining({
        id: 7,
        title: 'About',
        slug: 'about',
        body: expect.any(String),
        featured_image: 'https://example.test/b.png',
        status: 'publish',
        updated_at: '2026-12-02T00:00:00Z',
        published_at: '2026-12-01T00:00:00Z',
      })
    );
  });

  it('uses the copy-region slug before page and pathname slugs', async () => {
    const { scope, saveContent } = makeScope({
      activeRegionId: 'events-trainings',
      pageSlug: 'about',
      documentSlug: 'about',
      pathname: '/events',
    });

    await saveVisualEditPageSettings(scope, event);

    expect(saveContent).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'copy-events-trainings' }),
      undefined
    );
  });
});
