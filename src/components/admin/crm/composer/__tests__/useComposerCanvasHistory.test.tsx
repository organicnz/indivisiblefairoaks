// @vitest-environment jsdom-same-realm
import { act, type RefObject } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ComposerBlock } from '../types';
import { type ComposerCanvasHistory, useComposerCanvasHistory } from '../useComposerCanvasHistory';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function HistoryHarness({
  blocks,
  onChange,
  apiRef,
}: {
  blocks: ComposerBlock[];
  onChange: (next: ComposerBlock[]) => void;
  apiRef: RefObject<ComposerCanvasHistory | null>;
}) {
  const history = useComposerCanvasHistory(blocks, onChange);
  apiRef.current = history;
  return <div data-testid="blocks">{blocks.map((block) => block.id).join(',')}</div>;
}

describe('useComposerCanvasHistory', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('tracks commits, undo/redo calls and keyboard shortcuts, and resets on external change', async () => {
    const initial: ComposerBlock[] = [{ id: 'b_1', type: 'text', content: 'First' }];
    const changed: ComposerBlock[] = [{ id: 'b_1', type: 'text', content: 'Second' }];
    const replaced: ComposerBlock[] = [{ id: 'b_2', type: 'text', content: 'External' }];
    const apiRef: RefObject<ComposerCanvasHistory | null> = { current: null };
    let current = initial;
    const onChange = vi.fn((next: ComposerBlock[]) => {
      current = next;
      render();
    });
    const render = () => {
      act(() => {
        root.render(<HistoryHarness blocks={current} onChange={onChange} apiRef={apiRef} />);
      });
    };

    render();
    expect(apiRef.current?.canUndo).toBe(false);
    expect(apiRef.current?.canRedo).toBe(false);

    act(() => apiRef.current?.commitChange(changed));
    expect(onChange).toHaveBeenCalledWith(changed);
    expect(apiRef.current?.canUndo).toBe(true);
    expect(apiRef.current?.canRedo).toBe(false);
    expect(container.textContent).toBe('b_1');

    act(() => apiRef.current?.handleUndo());
    expect(current).toBe(initial);
    expect(apiRef.current?.canUndo).toBe(false);
    expect(apiRef.current?.canRedo).toBe(true);

    await act(async () => {
      window.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'y',
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
    });
    expect(current).toBe(changed);
    expect(apiRef.current?.canUndo).toBe(true);
    expect(apiRef.current?.canRedo).toBe(false);

    current = replaced;
    render();
    expect(apiRef.current?.canUndo).toBe(false);
    expect(apiRef.current?.canRedo).toBe(false);
  });
});
