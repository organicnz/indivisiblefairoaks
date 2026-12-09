// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContentEditor } from '@/components/admin/content/ContentEditor';

/**
 * The pages, posts and news surfaces all render `ContentEditor`. This test is
 * the wiring proof: it fails if ContentEditor stops consuming the shared
 * persistence hook, stops handing it the document itself, or grows a private
 * copy of the save lifecycle and its snapshot definition again.
 */
const useDocumentSession = vi.hoisted(() => vi.fn());

vi.mock('@/components/admin/editorial/useDocumentSession', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/components/admin/editorial/useDocumentSession')>();
  useDocumentSession.mockImplementation(actual.useDocumentSession);
  return { ...actual, useDocumentSession };
});

const saveContent = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock('@/lib/actions/content', () => ({ saveContent }));
vi.mock('sonner', () => ({ toast }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), push: vi.fn() }),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('ContentEditor shared document session', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    useDocumentSession.mockClear();
    saveContent.mockReset();
    saveContent.mockResolvedValue({ success: true, data: { id: 7 } });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('consumes useDocumentSession with the document, not a surface snapshot', () => {
    act(() => {
      root.render(
        <ContentEditor
          initial={{
            id: 7,
            slug: 'meeting-notes',
            title: 'Meeting notes',
            body: '<p>March agenda</p>',
            excerpt: '',
            type: 'post',
            status: 'publish',
            featuredImage: '',
            publishedAt: null,
          }}
          siteHost="indivisiblefairoaks.org"
        />
      );
    });

    expect(useDocumentSession).toHaveBeenCalledWith(
      expect.objectContaining({
        document: expect.objectContaining({ title: 'Meeting notes', type: 'post' }),
      })
    );
    expect(useDocumentSession.mock.calls[0]?.[0]).not.toHaveProperty('snapshot');
  });
});
