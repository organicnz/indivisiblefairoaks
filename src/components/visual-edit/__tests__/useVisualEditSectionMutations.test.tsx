// @vitest-environment jsdom-same-realm
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import type { SectionMutationScope } from '@/components/visual-edit/section-mutation-scope';
import {
  useVisualEditBlockReorder,
  useVisualEditSectionDeletion,
  useVisualEditSectionMove,
  useVisualEditSectionTransforms,
} from '@/components/visual-edit/useVisualEditSectionMutations';
import type { Block } from '@/lib/blocks';
import type { VisualSection } from '@/lib/visual-sections';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

const blocks = [
  { id: 'a', type: 'paragraph', html: 'A' },
  { id: 'b', type: 'paragraph', html: 'B' },
  { id: 'c', type: 'paragraph', html: 'C' },
] as unknown as Block[];
const sections = [
  { key: 'a', blockIndex: 0, domIndex: 0, ordinal: 0, label: 'A' },
  { key: 'b', blockIndex: 1, domIndex: 1, ordinal: 1, label: 'B' },
  { key: 'c', blockIndex: 2, domIndex: 2, ordinal: 2, label: 'C' },
] as unknown as VisualSection[];

function makeScope(overrides: Partial<SectionMutationScope> = {}): SectionMutationScope {
  const blocksRef = { current: [...blocks] };
  return {
    blocksRef,
    sections,
    selectedBlockIds: new Set(['b']),
    activeBlockIndex: 1,
    composer: { reconcileAfterDelete: vi.fn(() => vi.fn()) },
    applyComposerDraft: vi.fn(),
    commitBlocks: vi.fn((next: Block[]) => {
      blocksRef.current = next;
    }),
    persistBlocks: vi.fn(async () => ({ success: true })),
    undo: vi.fn(),
    refuseDocumentMutation: vi.fn(() => false),
    setSelectedBlockIds: vi.fn(),
    setActiveBlockIndex: vi.fn(),
    setReorderConfirm: vi.fn(),
    ...overrides,
  };
}

describe('useVisualEditSectionMutations', () => {
  it('deletes in descending index order and rolls back the whole batch on a failed save', async () => {
    const scope = makeScope({ persistBlocks: vi.fn(async () => ({ success: false })) });
    let api!: ReturnType<typeof useVisualEditSectionDeletion>;
    function Host() {
      api = useVisualEditSectionDeletion(scope);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Host)));
    await act(async () => void (await api.deleteSections([0, 1])));

    expect(scope.commitBlocks).toHaveBeenNthCalledWith(1, expect.any(Array), 'batch-delete');
    expect(scope.persistBlocks).toHaveBeenCalledWith(
      expect.any(Array),
      '2 sections deleted',
      expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) })
    );
    expect(scope.commitBlocks).toHaveBeenLastCalledWith(blocks);
    expect(scope.setSelectedBlockIds).toHaveBeenLastCalledWith(new Set(['b']));
    expect(scope.setActiveBlockIndex).toHaveBeenLastCalledWith(1);
    act(() => root.unmount());
  });

  it('moves the composer to the surviving neighbour and persists with an undo action', async () => {
    const scope = makeScope();
    let api!: ReturnType<typeof useVisualEditSectionMove>;
    function Host() {
      api = useVisualEditSectionMove(scope);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Host)));
    await act(async () => void (await api(1, 'down')));

    expect(scope.commitBlocks).toHaveBeenCalledWith(expect.any(Array), 'move:1');
    expect(scope.setActiveBlockIndex).toHaveBeenCalledWith(2);
    expect(scope.persistBlocks).toHaveBeenCalledWith(
      expect.any(Array),
      'Section order updated',
      expect.objectContaining({ action: expect.objectContaining({ label: 'Undo' }) })
    );
    act(() => root.unmount());
  });

  it('converts only a leaf block and skips rows', async () => {
    const rowScope = makeScope({
      blocksRef: { current: [{ id: 'r', type: 'row', html: '' } as unknown as Block] },
    });
    let api!: ReturnType<typeof useVisualEditSectionTransforms>;
    function Host() {
      api = useVisualEditSectionTransforms(rowScope);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Host)));
    await act(async () => void (await api.convert(0, 'heading')));
    expect(rowScope.commitBlocks).not.toHaveBeenCalled();
    act(() => root.unmount());
  });

  it('asks for confirmation before a reorder write', async () => {
    const scope = makeScope();
    let api!: ReturnType<typeof useVisualEditBlockReorder>;
    function Host() {
      api = useVisualEditBlockReorder(scope);
      return null;
    }
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Host)));
    act(() => api.reorderWithConfirmation(0, 2));
    expect(scope.setReorderConfirm).toHaveBeenCalledWith({
      fromIndex: 0,
      toIndex: 2,
      label: expect.any(String),
    });
    expect(scope.commitBlocks).not.toHaveBeenCalled();
    act(() => root.unmount());
  });
});
