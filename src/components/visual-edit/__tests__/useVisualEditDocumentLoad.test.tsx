// @vitest-environment jsdom-same-realm
import { act, type SetStateAction } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type DocumentLoadState,
  useVisualEditDocumentLoad,
  type VisualEditDocumentLoadApi,
  type VisualEditDocumentLoadScope,
} from '@/components/visual-edit/useVisualEditDocumentLoad';
import { EMPTY_HISTORY } from '@/lib/editor-history';
import type { VisualContentRow } from '@/types/unified';

const getContentBySlugForEdit = vi.hoisted(() => vi.fn());
const getContentForEdit = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('@/lib/actions/content', () => ({ getContentBySlugForEdit, getContentForEdit }));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const row = {
  id: 7,
  title: 'About',
  slug: 'about',
  body: '<p>Server body</p>',
  status: 'publish',
  featured_image: null,
  type: 'page',
  excerpt: null,
  metadata: {},
  updated_at: '2026-12-01T00:00:00Z',
  created_at: '2026-12-01T00:00:00Z',
  published_at: '2026-12-01T00:00:00Z',
} as VisualContentRow;

describe('useVisualEditDocumentLoad', () => {
  let container: HTMLDivElement;
  let rootElement: HTMLDivElement;
  let root: Root;
  let scope: VisualEditDocumentLoadScope;
  let api: VisualEditDocumentLoadApi;
  let loadState: DocumentLoadState;
  let dirty: boolean;

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    getContentBySlugForEdit.mockReset();
    getContentForEdit.mockReset();
    toast.error.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    rootElement = document.createElement('div');
    rootElement.innerHTML = '<h1>Visible fallback</h1>';
    document.body.appendChild(rootElement);
    root = createRoot(container);
    loadState = 'idle';
    dirty = false;
    scope = {
      identity: {
        pathname: '/about',
        activeRegionId: null,
        pageRegions: [],
        documentSlug: 'about',
        activeRegion: null,
        target: null,
      },
      state: {
        document: {
          blocks: [],
          setBlocks: vi.fn(),
          blocksRef: { current: [] },
          contentRow: null,
          setContentRow: vi.fn(),
          pageTitle: '',
          setPageTitle: vi.fn(),
          pageSlug: '',
          setPageSlug: vi.fn(),
          pageFeaturedImage: '',
          setPageFeaturedImage: vi.fn(),
          pageStatus: 'draft' as const,
          setPageStatus: vi.fn(),
          savedBody: '',
          setSavedBody: vi.fn(),
          documentLoadState: 'idle' as const,
          setDocumentLoadState: vi.fn((next: SetStateAction<DocumentLoadState>) => {
            loadState = typeof next === 'function' ? next(loadState) : next;
          }),
          documentLoadStateRef: {
            get current() {
              return loadState;
            },
          },
          history: EMPTY_HISTORY,
          setHistory: vi.fn(),
          historyRef: { current: EMPTY_HISTORY },
          recoveredDraft: null,
          setRecoveredDraft: vi.fn(),
        },
        selection: {
          setSelectedBlockIds: vi.fn(),
          setActiveBlockIndex: vi.fn(),
          readSelectedIds: () => new Set<string>(),
        },
        dialogs: {
          setIsSettingsOpen: vi.fn(),
          setIsRevisionsOpen: vi.fn(),
          setRevisions: vi.fn(),
          setRevisionsContentId: vi.fn(),
        },
        session: {
          setAutosaveFailure: vi.fn(),
          resetComposerSelection: vi.fn(),
          setPendingRegionSwitch: vi.fn(),
          setPendingRouteChange: vi.fn(),
          setReloadAfterComposerClose: vi.fn(),
        },
      },
      shared: {
        rootRef: { current: rootElement },
      },
      composer: {
        isOpen: () => false,
        readState: () => ({ blockIndex: null, selectedIds: [] }),
      },
      actions: {
        requestComposerClose: vi.fn(),
        findEffectiveVisualEditRoot: () => rootElement,
        isDirty: () => dirty,
      },
      active: true,
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    rootElement.remove();
    vi.unstubAllGlobals();
  });

  function Probe({ value }: { value: VisualEditDocumentLoadScope }) {
    api = useVisualEditDocumentLoad(value);
    return null;
  }

  const render = () =>
    act(() => {
      root.render(<Probe value={scope} />);
    });

  it('installs the server row and makes it the saved baseline', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ content: row }),
    } as Response);
    render();
    await act(async () => {
      await api.load();
    });

    expect(scope.state.document.setContentRow).toHaveBeenCalledWith(row);
    expect(scope.state.document.setBlocks).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ type: 'paragraph' })])
    );
    expect(scope.state.document.setSavedBody).toHaveBeenCalled();
    expect(scope.state.document.setDocumentLoadState).toHaveBeenLastCalledWith('ready');
    expect(scope.state.document.blocksRef.current).not.toHaveLength(0);
  });

  it('falls back to the visible DOM and reports degraded when the read fails', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('offline'));
    getContentBySlugForEdit.mockRejectedValue(new Error('offline'));
    render();
    await act(async () => {
      await api.load();
    });

    expect(scope.state.document.setDocumentLoadState).toHaveBeenLastCalledWith('degraded');
    expect(scope.state.document.blocksRef.current).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'heading', html: 'Visible fallback' }),
      ])
    );
  });

  it('does not fetch over unsaved edits in the same document', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ content: row }),
    } as Response);
    render();
    await act(async () => {
      await api.load();
    });

    vi.mocked(scope.state.document.setDocumentLoadState).mockClear();
    dirty = true;
    await act(async () => {
      await api.load();
    });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(scope.state.document.setDocumentLoadState).not.toHaveBeenCalled();
  });

  it('does not let a stale response paint over the newer document', async () => {
    let resolveFirst: ((value: Response) => void) | undefined;
    vi.mocked(fetch)
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveFirst = resolve;
          })
      )
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: { ...row, id: 8, slug: 'contact', title: 'Contact' } }),
      } as Response);

    render();
    const first = api.load();
    scope.identity = { ...scope.identity, pathname: '/contact', documentSlug: 'contact' };
    render();
    await act(async () => {
      await api.load();
    });
    await act(async () => {
      resolveFirst?.({
        ok: true,
        json: async () => ({ content: row }),
      } as Response);
      await first;
    });

    expect(scope.state.document.setContentRow).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 8, title: 'Contact' })
    );
    expect(scope.state.document.setContentRow).not.toHaveBeenCalledWith(row);
  });
  it.each([
    ['/', 'home', 'Home'],
    ['/Choir Retreat', 'choir-retreat', 'Choir Retreat'],
  ])(
    'derives the fallback slug and title for %s when no row exists',
    async (pathname, expectedSlug, expectedTitle) => {
      rootElement.innerHTML = '<p>Visible fallback</p>';
      scope.identity = { ...scope.identity, pathname, documentSlug: null };
      vi.mocked(fetch).mockResolvedValue({
        ok: true,
        json: async () => ({ content: null }),
      } as Response);
      getContentBySlugForEdit.mockResolvedValue(null);
      render();
      await act(async () => {
        await api.load();
      });

      expect(scope.state.document.setPageSlug).toHaveBeenCalledWith(expectedSlug);
      expect(scope.state.document.setPageTitle).toHaveBeenCalledWith(expectedTitle);
    }
  );

  it('keeps its reload bypass internal and consumes it once', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ content: row }),
    } as Response);
    render();
    await act(async () => {
      await api.load();
    });
    expect(fetch).toHaveBeenCalledTimes(1);

    dirty = true;
    await act(async () => {
      await api.load();
    });
    expect(fetch).toHaveBeenCalledTimes(1);

    api.allowSameDocumentReload();
    await act(async () => {
      await api.load();
    });
    expect(fetch).toHaveBeenCalledTimes(2);

    await act(async () => {
      await api.load();
    });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
