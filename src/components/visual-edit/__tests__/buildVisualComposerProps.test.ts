// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { buildVisualComposerProps } from '@/components/visual-edit/buildVisualComposerProps';
import type { Block } from '@/lib/blocks';

const block: Block = { id: 'b1', type: 'paragraph', html: 'Text' };

describe('buildVisualComposerProps', () => {
  it('maps the batch target to the selected indexes, not only the active block', () => {
    const onSaveBlocks = vi.fn();
    const props = buildVisualComposerProps({
      state: {
        open: true,
        block,
        blockIndex: 1,
        selectedBlockIndexes: [1, 2, 3],
        selectedBlockTargets: [
          { index: 1, label: 'One', type: 'paragraph' },
          { index: 2, label: 'Two', type: 'heading' },
        ],
        expectedSelectedCount: 3,
        takenAnchorIds: ['anchor-one'],
        initialMode: 'section',
        closeRequest: 4,
        applyBlockedReason: 'Read only',
        canNavigatePrevious: true,
        canNavigateNext: false,
      },
      actions: {
        onClose: vi.fn(),
        onSaveBlock: vi.fn(),
        onSaveBlocks,
        onLocateBlock: vi.fn(),
        onNavigateBlock: vi.fn(),
        onMoveBlock: vi.fn(),
        onPreviewChange: vi.fn(),
        onCloseRequestCanceled: vi.fn(),
        onDeleteBlock: vi.fn(),
        onDeleteBlocks: vi.fn(),
        onCopyBlockJson: vi.fn(),
        onPasteBlockJson: vi.fn(),
      },
    });

    expect(props.open).toBe(true);
    expect(props.blockIndex).toBe(1);
    expect(props.selectedBlockIndexes).toEqual([1, 2, 3]);
    expect(props.expectedSelectedCount).toBe(3);
    expect(props.applyBlockedReason).toBe('Read only');
    expect(props.canNavigateNext).toBe(false);
    expect(props.onSaveBlocks).toBe(onSaveBlocks);
  });
});
