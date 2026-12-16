// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useVisualEditPersist,
  type VisualEditPersistResult,
  type VisualEditPersistScope,
} from '@/components/visual-edit/useVisualEditPersist';
import type { Block } from '@/lib/blocks';
import type { VisualContentRow } from '@/types/unified';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/lib/blocks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/blocks')>();
  return { ...actual, serializeBlocks: vi.fn(() => '<p>serialized</p>') };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const block: Block = { id: 'block-1', type: 'paragraph', html: 'Text' };

describe('useVisualEditPersist', () => {
  let container: HTMLDivElement;
  let root: Root;
  let persist: (
    blocks: Block[],
    message?: string,
    options?: { action?: { label: string; onClick: () => void } },
    status?: 'publish' | 'draft'
  ) => Promise<VisualEditPersistResult>;
  let scope: VisualEditPersistScope;
  let epoch: number;

  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
    epoch = 3;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    scope = {
      document: {
        row: {
          id: 7,
          title: 'About',
          slug: 'about',
          status: 'draft',
          updated_at: '2026-12-01T00:00:00Z',
          featured_image: null,
          excerpt: null,
          type: 'page',
          metadata: {},
        } as VisualContentRow,
        slug: 'about',
        pathname: '/about',
        regionId: null,
        regionLabel: null,
        title: 'About',
        featuredImage: '',
        targetLabel: null,
      },
      guards: { refusal: () => null, inlineEditOpen: () => false },
      lifecycle: {
        documentEpoch: () => epoch,
        save: vi.fn(async () => ({
          success: true as const,
          data: {
            id: 7,
            updatedAt: '2026-12-02T00:00:00Z',
            publishedAt: '2026-12-02T00:00:00Z',
          },
        })),
        setSaving: vi.fn(),
      },
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe({ value }: { value: VisualEditPersistScope }) {
    persist = useVisualEditPersist(value);
    return null;
  }

  const render = () =>
    act(() => {
      root.render(<Probe value={scope} />);
    });

  it('writes the serialized body, adopts the acknowledged baseline, and clears the draft', async () => {
    render();
    const result = await act(async () => persist([block], 'Page saved'));

    expect(result.success).toBe(true);
    expect(scope.lifecycle.save).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 7,
        title: 'About',
        slug: 'about',
        excerpt: null,
        type: 'page',
        status: 'draft',
        body: '<p>serialized</p>',
        featuredImage: null,
        publishedAt: undefined,
        expectedUpdatedAt: '2026-12-01T00:00:00Z',
        metadata: {},
      }),
      undefined
    );
    expect(result.saved).toEqual(
      expect.objectContaining({
        body: '<p>serialized</p>',
        status: 'draft',
        title: 'About',
        slug: 'about',
        data: expect.objectContaining({ updatedAt: '2026-12-02T00:00:00Z' }),
      })
    );
    expect(scope.lifecycle.setSaving).toHaveBeenNthCalledWith(1, true);
    expect(scope.lifecycle.setSaving).toHaveBeenLastCalledWith(false);
  });

  it('reports a failed write and keeps the saved baseline untouched', async () => {
    vi.mocked(scope.lifecycle.save).mockResolvedValue({ success: false, error: 'Nope' });
    render();
    const result = await act(async () => persist([block]));

    expect(result).toEqual({ success: false, error: 'Nope' });
    expect(toast.error).toHaveBeenCalledWith('Nope');
    expect(result.saved).toBeUndefined();
    expect(scope.lifecycle.setSaving).toHaveBeenLastCalledWith(false);
  });

  it('does not adopt a write that finished after the document changed', async () => {
    vi.mocked(scope.lifecycle.save).mockImplementation(async () => {
      epoch += 1;
      return {
        success: true as const,
        data: {
          id: 7,
          updatedAt: '2026-12-02T00:00:00Z',
          publishedAt: '2026-12-02T00:00:00Z',
        },
      };
    });
    render();
    const result = await act(async () => persist([block]));

    expect(result).toEqual({ success: true, stale: true });
    expect(result.saved).toBeUndefined();
  });

  it.each([
    ['/', 'home', 'Home'],
    ['/Choir Retreat', 'choir-retreat', 'Choir Retreat'],
  ])(
    'derives the fallback slug and title for %s when the document has no row or slug',
    async (pathname, expectedSlug, expectedTitle) => {
      scope.document = {
        ...scope.document,
        row: null,
        slug: null,
        pathname,
        title: '',
        featuredImage: '',
        targetLabel: null,
      };
      render();
      const result = await act(async () => persist([block]));

      expect(scope.lifecycle.save).toHaveBeenCalledWith(
        expect.objectContaining({
          id: undefined,
          title: expectedTitle,
          slug: expectedSlug,
          excerpt: null,
          type: 'page',
          status: 'draft',
          body: '<p>serialized</p>',
          featuredImage: null,
          publishedAt: undefined,
          expectedUpdatedAt: undefined,
          metadata: {},
        }),
        undefined
      );
      expect(result.saved).toEqual(
        expect.objectContaining({ title: expectedTitle, slug: expectedSlug })
      );
    }
  );

  it('refuses before calling the server when the document is not savable', async () => {
    scope.guards.refusal = () => 'This page has no CMS row.';
    render();
    const result = await act(async () => persist([block]));

    expect(result).toEqual({ success: false, error: 'This page has no CMS row.' });
    expect(scope.lifecycle.save).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith('This page has no CMS row.');
  });

  it('refuses an inline edit before serializing or calling the server', async () => {
    scope.guards.inlineEditOpen = () => true;
    render();
    const result = await act(async () => persist([block]));

    expect(result).toEqual({
      success: false,
      error: 'Save or cancel the inline text edit before saving the page.',
    });
    expect(scope.lifecycle.save).not.toHaveBeenCalled();
    expect(scope.lifecycle.setSaving).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(
      'Save or cancel the inline text edit before saving the page.'
    );
  });
});
