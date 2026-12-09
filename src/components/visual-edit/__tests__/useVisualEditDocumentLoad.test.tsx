// @vitest-environment jsdom-same-realm
import { act, type SetStateAction } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type DocumentLoadState,
  useVisualEditDocumentLoad,
  type VisualEditDocumentLoadScope,
} from '@/components/visual-edit/useVisualEditDocumentLoad';
import type { Block } from '@/lib/blocks';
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
  let load: () => Promise<void>;
  let loadState: DocumentLoadState;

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
        setBlocks: vi.fn(),
        setContentRow: vi.fn(),
        setPageTitle: vi.fn(),
        setPageSlug: vi.fn(),
        setPageFeaturedImage: vi.fn(),
        setPageStatus: vi.fn(),
        setSavedBody: vi.fn(),
        setDocumentLoadState: vi.fn((next: SetStateAction<DocumentLoadState>) => {
          loadState = typeof next === 'function' ? next(loadState) : next;
        }),
        setSelectedBlockIds: vi.fn(),
        setActiveBlockIndex: vi.fn(),
        setVcSelectedBlockIds: vi.fn(),
        setIsSettingsOpen: vi.fn(),
        setIsRevisionsOpen: vi.fn(),
        setRevisions: vi.fn(),
        setRevisionsContentId: vi.fn(),
        setRecoveredDraft: vi.fn(),
        setAutosaveFailure: vi.fn(),
        setHistory: vi.fn(),
        setPendingRegionSwitch: vi.fn(),
        setPendingRouteChange: vi.fn(),
        setReloadAfterComposerClose: vi.fn(),
      },
      refs: {
        allowDirtyRouteLoadRef: { current: null },
        allowSameDocumentReloadRef: { current: false },
        dirtyRef: { current: false },
        mountedRef: { current: true },
        editingActiveRef: { current: true },
        loadGenerationRef: { current: 0 },
        documentEpochRef: { current: 0 },
        loadedDocumentKeyRef: { current: null },
        loadedRouteRef: { current: null },
        loadedPathnameRef: { current: null },
        waitingForRegionRef: { current: false },
        blocksRef: { current: [] as Block[] },
        vcBlockIndexRef: { current: null },
        selectedBlockIdsRef: { current: new Set<string>() },
        vcSelectedBlockIdsRef: { current: [] },
        historyRef: { current: EMPTY_HISTORY },
        rootRef: { current: rootElement },
        isVisualComposerOpenRef: { current: false },
        documentLoadStateRef: {
          get current() {
            return loadState;
          },
        },
        pendingRouteChangeRef: { current: false },
      },
      actions: {
        requestComposerClose: vi.fn(),
        findEffectiveVisualEditRoot: () => rootElement,
      },
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    rootElement.remove();
    vi.unstubAllGlobals();
  });

  function Probe({ value }: { value: VisualEditDocumentLoadScope }) {
    load = useVisualEditDocumentLoad(value);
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
      await load();
    });

    expect(scope.state.setContentRow).toHaveBeenCalledWith(row);
    expect(scope.state.setBlocks).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ type: 'paragraph' })])
    );
    expect(scope.state.setSavedBody).toHaveBeenCalled();
    expect(scope.state.setDocumentLoadState).toHaveBeenLastCalledWith('ready');
    expect(scope.refs.blocksRef.current).not.toHaveLength(0);
  });

  it('falls back to the visible DOM and reports degraded when the read fails', async () => {
    vi.mocked(fetch).mockRejectedValue(new Error('offline'));
    getContentBySlugForEdit.mockRejectedValue(new Error('offline'));
    render();
    await act(async () => {
      await load();
    });

    expect(scope.state.setDocumentLoadState).toHaveBeenLastCalledWith('degraded');
    expect(scope.refs.blocksRef.current).toEqual(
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
      await load();
    });

    vi.mocked(scope.state.setDocumentLoadState).mockClear();
    scope.refs.dirtyRef.current = true;
    await act(async () => {
      await load();
    });

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(scope.state.setDocumentLoadState).not.toHaveBeenCalled();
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
    const first = load();
    scope.identity = { ...scope.identity, pathname: '/contact', documentSlug: 'contact' };
    render();
    await act(async () => {
      await load();
    });
    await act(async () => {
      resolveFirst?.({
        ok: true,
        json: async () => ({ content: row }),
      } as Response);
      await first;
    });

    expect(scope.state.setContentRow).toHaveBeenLastCalledWith(
      expect.objectContaining({ id: 8, title: 'Contact' })
    );
    expect(scope.state.setContentRow).not.toHaveBeenCalledWith(row);
  });
});
