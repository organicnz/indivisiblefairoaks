// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from 'vitest';
import {
  type BlockChangeHandler,
  type BlockDraftBridge,
  useBlockDraftBridge,
} from '@/components/admin/content/useBlockDraftBridge';
import type { Block } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The bridge is the one piece of shared mutable state in every authoring
 * surface: a keystroke reaches the DOM immediately and the model up to 120ms
 * later. These tests pin the two rules the editor relies on — a burst spanning
 * two blocks is one model transition, and every structural operation builds
 * from the words on screen rather than the words last saved.
 */
describe('useBlockDraftBridge', () => {
  let container: HTMLDivElement;
  let root: Root;
  let onChange: Mock<BlockChangeHandler>;
  let bridge: BlockDraftBridge;

  const blocks: Block[] = [
    { id: 'a', type: 'paragraph', html: 'One' },
    { id: 'b', type: 'paragraph', html: 'Two' },
  ];

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    onChange = vi.fn<BlockChangeHandler>();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  function Probe({ value }: { value: Block[] }) {
    bridge = useBlockDraftBridge(value, onChange);
    return null;
  }

  const render = (value = blocks) =>
    act(() => {
      root.render(<Probe value={value} />);
    });

  it('flushes a burst that spans two blocks as one change, with a sorted intent', () => {
    render();
    act(() => {
      bridge.scheduleUpdate(blocks[0], 'One A');
      bridge.scheduleUpdate(blocks[1], 'Two B');
      vi.advanceTimersByTime(200);
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const [next, intent] = onChange.mock.calls[0];
    expect(next.map((block) => (block.type === 'paragraph' ? block.html : ''))).toEqual([
      'One A',
      'Two B',
    ]);
    expect(intent).toBe('type:a,b');
  });

  it('folds pending keystrokes into a structural operation without a second change', () => {
    render();
    act(() => {
      bridge.scheduleUpdate(blocks[0], 'One A');
      bridge.structural((current) => [...current, { id: 'c', type: 'paragraph', html: 'New' }]);
    });

    expect(onChange).toHaveBeenCalledTimes(1);
    const [next, intent] = onChange.mock.calls[0];
    expect(next.map((block) => block.id)).toEqual(['a', 'b', 'c']);
    expect(next[0]).toEqual({ id: 'a', type: 'paragraph', html: 'One A' });
    expect(intent).toBe(null);

    // The pending edit belonged to that transition; it must not flush again.
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('reads the live document, so an operation sees text the model has not received', () => {
    render();
    act(() => {
      bridge.scheduleUpdate(blocks[1], 'Two B');
    });
    expect(bridge.liveBlocks()[1]).toEqual({ id: 'b', type: 'paragraph', html: 'Two B' });
  });

  it('never commits a pending flush after unmount', () => {
    render();
    act(() => {
      bridge.scheduleUpdate(blocks[0], 'One A');
    });
    act(() => root.unmount());
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onChange).not.toHaveBeenCalled();
  });
});
