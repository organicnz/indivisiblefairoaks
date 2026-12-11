// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useVisualEditComposer,
  type VisualEditComposerApi,
  type VisualEditComposerScope,
} from '@/components/visual-edit/useVisualEditComposer';
import type { Block } from '@/lib/blocks';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const first: Block = { id: 'first', type: 'paragraph', html: 'One' };
const second: Block = { id: 'second', type: 'heading', level: 2, html: 'Two' };

describe('useVisualEditComposer', () => {
  let container: HTMLDivElement;
  let root: Root;
  let api: VisualEditComposerApi;
  let scope: VisualEditComposerScope;
  let selectedIndexes: Set<number>;

  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
    selectedIndexes = new Set();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    scope = {
      document: {
        blocks: [first, second],
        blocksRef: { current: [first, second] },
        selectedIndexes,
        setActiveBlock: vi.fn(),
        selectOnly: vi.fn(),
        setBlocks: vi.fn(),
        commitBlocks: vi.fn(),
        refusal: () => null,
        refuseMutation: () => false,
      },
      chrome: { setDockCollapsed: vi.fn(), setSidebarTab: vi.fn() },
      preview: {
        current: { apply: vi.fn(), commit: vi.fn() },
      },
      active: true,
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe({ value }: { value: VisualEditComposerScope }) {
    api = useVisualEditComposer(value);
    return null;
  }

  const render = () =>
    act(() => {
      root.render(<Probe value={scope} />);
    });

  const rerender = () => {
    act(() => {
      root.render(<Probe value={scope} />);
    });
  };

  it('opens on a batch and keeps every selected target', () => {
    selectedIndexes = new Set([0, 1]);
    scope.document.selectedIndexes = selectedIndexes;
    render();
    act(() => api.openComposer('block', 0));

    expect(api.open).toBe(true);
    expect(api.blockIndex).toBe(0);
    expect(api.selectedIds).toEqual(['first', 'second']);
    expect(api.selectedTargets.map((target) => target.index)).toEqual([0, 1]);
    expect(scope.document.setActiveBlock).toHaveBeenCalledWith(0);
    expect(scope.document.selectOnly).not.toHaveBeenCalled();
    expect(scope.chrome.setDockCollapsed).toHaveBeenCalledWith(false);
    expect(scope.chrome.setSidebarTab).toHaveBeenCalledWith('composer');
  });

  it('opens on one block and replaces a batch that does not include it', () => {
    selectedIndexes = new Set([0]);
    scope.document.selectedIndexes = selectedIndexes;
    render();
    act(() => api.openComposer('section', 1));

    expect(api.blockIndex).toBe(1);
    expect(api.mode).toBe('section');
    expect(api.selectedIds).toEqual([]);
    expect(scope.document.setActiveBlock).toHaveBeenCalledWith(1);
    expect(scope.document.selectOnly).toHaveBeenCalledWith(1);
  });

  it('closes the panel and clears the batch, but remembers the block', () => {
    selectedIndexes = new Set([0, 1]);
    scope.document.selectedIndexes = selectedIndexes;
    render();
    act(() => api.openComposer('block', 0));
    act(() => api.close());

    expect(api.open).toBe(false);
    expect(api.selectedIds).toEqual([]);
    expect(api.blockId).toBe('first');
    expect(api.isOpen()).toBe(false);
  });

  it('increments the close request without closing the panel', () => {
    render();
    act(() => api.openComposer('block', 0));
    act(() => api.requestClose());
    rerender();

    expect(api.closeRequest).toBe(1);
    expect(api.open).toBe(true);
  });

  it('navigates to the next block and leaves the batch behind', () => {
    selectedIndexes = new Set([0, 1]);
    scope.document.selectedIndexes = selectedIndexes;
    render();
    act(() => api.openComposer('block', 0));
    act(() => api.navigate('next'));

    expect(api.blockIndex).toBe(1);
    expect(api.selectedIds).toEqual([]);
    expect(scope.document.selectOnly).toHaveBeenLastCalledWith(1);
  });

  it('moves the composer to the surviving neighbour when its block is deleted', () => {
    render();
    act(() => api.openComposer('block', 1));
    let rollback = () => {};
    act(() => {
      rollback = api.reconcileAfterDelete([1], [first]);
    });

    expect(api.blockIndex).toBe(0);
    expect(api.open).toBe(true);

    act(() => rollback());
    expect(api.blockIndex).toBe(1);
  });

  it('closes the composer when the last block is deleted, and rollback reopens it', () => {
    render();
    act(() => api.openComposer('block', 0));
    let rollback = () => {};
    act(() => {
      rollback = api.reconcileAfterDelete([0], []);
    });

    expect(api.open).toBe(false);
    expect(api.blockId).toBeNull();

    act(() => rollback());
    expect(api.open).toBe(true);
    expect(api.blockId).toBe('first');
  });

  it('writes a block through the model and commits one history step', () => {
    render();
    act(() => api.openComposer('block', 0));
    let saved = false;
    act(() => {
      saved = api.saveBlock({ ...first, html: 'Changed' });
    });

    expect(saved).toBe(true);
    expect(scope.document.setBlocks).toHaveBeenCalledWith([
      expect.objectContaining({ id: 'first', html: 'Changed' }),
      second,
    ]);
    expect(scope.document.commitBlocks).toHaveBeenCalledWith(expect.any(Array), 'vc-edit:0');
    expect(scope.preview.current.commit).toHaveBeenCalledWith([0]);
    expect(toast.success).toHaveBeenCalledWith('Block #1 customized');
  });

  it('keeps each batch target’s own anchor id and inline style', () => {
    const styled: Block = {
      ...first,
      shell: { anchorId: 'keep-me', style: 'letter-spacing: 0.2em;' },
    };
    scope.document.blocks = [styled, second];
    scope.document.blocksRef = { current: [styled, second] };
    render();
    act(() => api.openComposer('block', 0));

    act(() => {
      api.saveBlocks(styled, [0, 1], 'p-4');
    });

    const written = vi.mocked(scope.document.setBlocks).mock.calls.at(-1)?.[0] as Block[];
    expect(written[0].shell).toMatchObject({
      anchorId: 'keep-me',
      style: 'letter-spacing: 0.2em;',
      className: 'p-4',
    });
    expect(written[1].shell?.style).toBeUndefined();
    expect(written[1].shell?.anchorId).toBeUndefined();
  });

  it('refuses a duplicate anchor id before writing', () => {
    const withAnchor: Block = { ...second, shell: { anchorId: 'used-anchor' } };
    scope.document.blocks = [first, withAnchor];
    scope.document.blocksRef = { current: [first, withAnchor] };
    render();
    act(() => api.openComposer('block', 0));
    let saved = true;
    act(() => {
      saved = api.saveBlock(first, undefined, 'used-anchor');
    });

    expect(saved).toBe(false);
    expect(scope.document.setBlocks).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('already used by block #2'));
  });

  it('clears the page preview when visual editing becomes inactive', () => {
    render();
    expect(scope.preview.current.apply).not.toHaveBeenCalled();

    scope.active = false;
    rerender();
    expect(scope.preview.current.apply).toHaveBeenCalledWith(null);
  });
});
