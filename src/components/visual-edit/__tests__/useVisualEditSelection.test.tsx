// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  useVisualEditSelection,
  type VisualEditSelectionApi,
} from '@/components/visual-edit/useVisualEditSelection';
import type { Block } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const first: Block = { id: 'first', type: 'paragraph', html: 'First' };
const second: Block = { id: 'second', type: 'paragraph', html: 'Second' };

describe('useVisualEditSelection', () => {
  let container: HTMLDivElement;
  let root: Root;
  let api: VisualEditSelectionApi;
  let blocks: Block[];
  const blocksRef: { current: Block[] } = { current: [] };

  beforeEach(() => {
    blocks = [first, second];
    blocksRef.current = blocks;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe() {
    api = useVisualEditSelection(blocks, blocksRef);
    return null;
  }

  const render = () => {
    act(() => {
      root.render(<Probe />);
    });
  };

  it('selects by id, so a reorder keeps the same block selected', () => {
    render();
    act(() => {
      api.selectBlockOnly(1);
    });
    expect(api.selectedBlockIds.has('second')).toBe(true);
    expect([...api.selectedBlockIndexes]).toEqual([1]);

    blocks = [second, first];
    blocksRef.current = blocks;
    render();
    expect([...api.selectedBlockIndexes]).toEqual([0]);
    expect(api.activeBlockIndex).toBe(1);
  });

  it('toggles a block in and out of a multi-selection', () => {
    render();
    act(() => {
      api.selectBlockOnly(0);
    });
    act(() => {
      api.toggleBlockSelection(1);
    });
    expect([...api.selectedBlockIndexes].sort()).toEqual([0, 1]);

    act(() => {
      api.toggleBlockSelection(0);
    });
    expect([...api.selectedBlockIndexes]).toEqual([1]);
  });

  it('clears the selection and the active frame together', () => {
    render();
    act(() => {
      api.selectBlockOnly(1);
    });
    act(() => {
      api.clearSelection();
    });
    expect(api.selectedBlockIds.size).toBe(0);
    expect(api.activeBlockIndex).toBeNull();
  });
});
