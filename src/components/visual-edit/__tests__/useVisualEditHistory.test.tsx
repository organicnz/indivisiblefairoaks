// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  useVisualEditHistory,
  type VisualEditHistoryScope,
} from '@/components/visual-edit/useVisualEditHistory';
import type { Block } from '@/lib/blocks';
import { EMPTY_HISTORY } from '@/lib/editor-history';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const block: Block = { id: 'block-1', type: 'paragraph', html: '<p>Text</p>' };

describe('useVisualEditHistory', () => {
  let container: HTMLDivElement;
  let root: Root;
  let scope: VisualEditHistoryScope;
  let api!: ReturnType<typeof useVisualEditHistory>;

  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    scope = {
      blocksRef: { current: [block] },
      setBlocks: vi.fn(),
      history: EMPTY_HISTORY,
      setHistory: vi.fn(),
      historyRef: { current: EMPTY_HISTORY },
      body: '<p>Text</p>',
      refreshSections: vi.fn(),
      inlineEditOpen: () => false,
      imageEditOpen: () => false,
      documentReadRefusal: () => null,
    };
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  function Probe({ value }: { value: VisualEditHistoryScope }) {
    api = useVisualEditHistory(value);
    return null;
  }

  const render = () =>
    act(() => {
      root.render(<Probe value={scope} />);
    });

  it('refuses undo while an inline text edit is open', () => {
    scope.inlineEditOpen = () => true;
    render();

    act(() => api.undo());

    expect(toast.info).toHaveBeenCalledWith(
      'Save or cancel the inline text edit before undoing a page change.'
    );
    expect(scope.setBlocks).not.toHaveBeenCalled();
    expect(scope.setHistory).not.toHaveBeenCalled();
  });

  it('refuses redo while an image edit is open', () => {
    scope.imageEditOpen = () => true;
    render();

    act(() => api.redo());

    expect(toast.info).toHaveBeenCalledWith(
      'Save or cancel the image edit before redoing a page change.'
    );
    expect(scope.setBlocks).not.toHaveBeenCalled();
    expect(scope.setHistory).not.toHaveBeenCalled();
  });

  it('keeps the document-read refusal ahead of the session blocker', () => {
    scope.documentReadRefusal = () => 'The saved document could not be read.';
    scope.inlineEditOpen = () => true;
    render();

    act(() => api.undo());

    expect(toast.error).toHaveBeenCalledWith('The saved document could not be read.');
    expect(toast.info).not.toHaveBeenCalled();
    expect(scope.setBlocks).not.toHaveBeenCalled();
  });
});
