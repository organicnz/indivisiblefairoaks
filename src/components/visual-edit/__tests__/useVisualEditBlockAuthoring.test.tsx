// @vitest-environment jsdom-same-realm
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rowStarterTemplate } from '@/components/visual-edit/block-library-templates';
import {
  useVisualEditBlockAuthoring,
  useVisualEditDocumentSave,
  type VisualEditBlockAuthoringScope,
  type VisualEditDocumentSaveScope,
} from '@/components/visual-edit/useVisualEditBlockAuthoring';
import type { Block, RowBlock } from '@/lib/blocks';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock('sonner', () => ({ toast }));
vi.mock('@/components/visual-edit/block-library-templates', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/components/visual-edit/block-library-templates')>();
  return {
    ...actual,
    rowStarterTemplate: vi.fn(actual.rowStarterTemplate),
  };
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('useVisualEditBlockAuthoring', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
    toast.info.mockReset();
    vi.mocked(rowStarterTemplate).mockClear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('adds a generic row through the registry starter with fresh ids', async () => {
    const committed: Block[][] = [];
    const openVisualComposer = vi.fn();
    const existing = { id: 'existing', type: 'paragraph', html: 'Existing' } as unknown as Block;
    const scope: VisualEditBlockAuthoringScope = {
      blocksRef: { current: [existing] },
      inlineSessionRef: { current: null },
      imageEditOpen: () => false,
      refuseDocumentMutation: () => false,
      describeUnsaveableDocument: () => null,
      commitBlocks: vi.fn((blocks: Block[]) => {
        committed.push(blocks);
        scope.blocksRef.current = blocks;
      }),
      setBlocks: vi.fn(),
      openVisualComposer,
    };
    let api!: ReturnType<typeof useVisualEditBlockAuthoring>;
    function Host() {
      api = useVisualEditBlockAuthoring(scope);
      return null;
    }
    await act(async () => root.render(createElement(Host)));

    act(() => api.addSection('row', 0));

    expect(rowStarterTemplate).toHaveBeenCalledWith(2);
    expect(committed).toHaveLength(1);
    const next = committed[0];
    expect(next.map((block) => block.type)).toEqual(['paragraph', 'row']);
    const row = next[1] as RowBlock;
    expect(row.id).toBeTruthy();
    expect(row.id).not.toBe(existing.id);
    expect(row.columns).toHaveLength(2);
    expect(new Set(row.columns.map((column) => column.id)).size).toBe(2);
    expect(row.columns.every((column) => column.blocks.length === 0)).toBe(true);
    expect(openVisualComposer).toHaveBeenCalledWith('block', 1);
  });

  it('refuses document save while an image edit is open', async () => {
    const persistBlocks = vi.fn(async () => ({ success: true }));
    const scope: VisualEditDocumentSaveScope = {
      blocksRef: { current: [{ id: 'existing', type: 'paragraph', html: 'Existing' }] },
      inlineSessionRef: { current: null },
      imageEditOpen: () => true,
      describeUnsaveableDocument: () => null,
      commitInlineEdit: vi.fn(),
      persistBlocks,
    };
    let save!: ReturnType<typeof useVisualEditDocumentSave>;
    function Host() {
      save = useVisualEditDocumentSave(scope);
      return null;
    }
    await act(async () => root.render(createElement(Host)));

    await act(async () => {
      await save('Page saved');
    });

    expect(persistBlocks).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenCalledWith(
      'Save or cancel the image edit before saving the page.'
    );
  });
});
