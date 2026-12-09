// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useVisualEditAutosave,
  VISUAL_EDIT_AUTOSAVE_DELAY_MS,
  type VisualEditAutosaveApi,
  type VisualEditAutosaveOptions,
} from '@/components/visual-edit/useVisualEditAutosave';
import type { Block } from '@/lib/blocks';
import type { VisualContentRow } from '@/types/unified';

const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const block: Block = { id: 'block-1', type: 'paragraph', html: 'Text' };

describe('useVisualEditAutosave', () => {
  let container: HTMLDivElement;
  let root: Root;
  let api: VisualEditAutosaveApi;
  let options: VisualEditAutosaveOptions;
  let handlePersistBlocks: ReturnType<
    typeof vi.fn<(blocks: Block[], successMessage?: string) => Promise<{ success: boolean }>>
  >;

  beforeEach(() => {
    vi.useFakeTimers();
    toast.error.mockReset();
    handlePersistBlocks = vi.fn<
      (blocks: Block[], successMessage?: string) => Promise<{ success: boolean }>
    >(async () => ({ success: true }));
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    options = {
      enabled: true,
      isAdmin: true,
      contentRow: { id: 7 } as VisualContentRow,
      dirty: true,
      savingBackend: false,
      inlineSession: null,
      imageSession: null,
      documentLoadState: 'ready',
      body: '<p>Text</p>',
      draftScope: '/about',
      handlePersistBlocks,
      blocksRef: { current: [block] },
      inlineSessionRef: { current: null },
      imageSessionRef: { current: null },
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  function Probe({ value }: { value: VisualEditAutosaveOptions }) {
    api = useVisualEditAutosave(value);
    return null;
  }

  const render = () => {
    act(() => {
      root.render(<Probe value={options} />);
    });
  };

  const rerender = () => {
    act(() => {
      root.render(<Probe value={options} />);
    });
  };

  it('writes after the quiet period, not before it', async () => {
    render();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISUAL_EDIT_AUTOSAVE_DELAY_MS - 1);
    });
    expect(handlePersistBlocks).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(handlePersistBlocks).toHaveBeenCalledTimes(1);
    expect(handlePersistBlocks).toHaveBeenCalledWith([block], '');
  });

  it('remembers the failed snapshot and does not retry the same body', async () => {
    handlePersistBlocks.mockResolvedValueOnce({ success: false });
    render();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISUAL_EDIT_AUTOSAVE_DELAY_MS);
    });

    expect(api.autosaveFailure).toEqual({ scope: '/about', snapshot: '<p>Text</p>' });
    expect(api.autosavePaused).toBe(true);

    rerender();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISUAL_EDIT_AUTOSAVE_DELAY_MS);
    });
    expect(handlePersistBlocks).toHaveBeenCalledTimes(1);

    options.body = '<p>Text changed</p>';
    rerender();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISUAL_EDIT_AUTOSAVE_DELAY_MS);
    });
    expect(handlePersistBlocks).toHaveBeenCalledTimes(2);
  });

  it('does not write while an inline edit or a save owns the document', async () => {
    options.inlineSession = {
      element: document.createElement('p'),
      initialHtml: '',
      dataPointKey: null,
      copyRegionId: null,
      blockIndex: 0,
      href: null,
      top: 0,
      left: 0,
    };
    render();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISUAL_EDIT_AUTOSAVE_DELAY_MS);
    });
    expect(handlePersistBlocks).not.toHaveBeenCalled();

    options.inlineSession = null;
    options.savingBackend = true;
    rerender();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(VISUAL_EDIT_AUTOSAVE_DELAY_MS);
    });
    expect(handlePersistBlocks).not.toHaveBeenCalled();
  });
});
