// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RowBlockEditor } from '@/components/visual-edit/composer/content/RowBlockEditor';
import type { RowBlock } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('RowBlockEditor', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  const sampleRow: RowBlock = {
    id: 'row-1',
    type: 'row',
    columns: [
      {
        id: 'col-1',
        blocks: [{ id: 'p-1', type: 'paragraph', html: '<p>Left Column Text</p>' }],
      },
      {
        id: 'col-2',
        blocks: [{ id: 'p-2', type: 'paragraph', html: '<p>Right Column Text</p>' }],
      },
    ],
  };

  it('names a list block by its items in the column', async () => {
    const listRow: RowBlock = {
      id: 'row-list',
      type: 'row',
      columns: [
        {
          id: 'col-list',
          blocks: [{ id: 'list-1', type: 'bulletList', items: ['Water', 'Sun hat'] }],
        },
      ],
    };

    await act(async () => {
      root.render(
        <RowBlockEditor
          currentBlock={listRow}
          onMoveColumn={vi.fn()}
          onUpdateLeaf={vi.fn()}
          onAddColumn={vi.fn()}
          onRemoveColumn={vi.fn()}
          onAddBlock={vi.fn()}
          onReorderBlock={vi.fn()}
          onRemoveBlock={vi.fn()}
        />
      );
    });

    expect(container.textContent).toContain('Bulleted list');
    expect(container.textContent).toContain('Water · Sun hat');
  });

  it('renders columns and child blocks', async () => {
    await act(async () => {
      root.render(
        <RowBlockEditor
          currentBlock={sampleRow}
          onMoveColumn={vi.fn()}
          onUpdateLeaf={vi.fn()}
          onAddColumn={vi.fn()}
          onRemoveColumn={vi.fn()}
          onAddBlock={vi.fn()}
          onReorderBlock={vi.fn()}
          onRemoveBlock={vi.fn()}
        />
      );
    });

    expect(container.textContent).toContain('Column 1');
    expect(container.textContent).toContain('Column 2');
    expect(container.textContent).toContain('Left Column Text');
    expect(container.textContent).toContain('Right Column Text');
  });

  it('calls onRemoveColumn when remove column button is clicked', async () => {
    const onRemoveColumn = vi.fn();

    await act(async () => {
      root.render(
        <RowBlockEditor
          currentBlock={sampleRow}
          onMoveColumn={vi.fn()}
          onUpdateLeaf={vi.fn()}
          onAddColumn={vi.fn()}
          onRemoveColumn={onRemoveColumn}
          onAddBlock={vi.fn()}
          onReorderBlock={vi.fn()}
          onRemoveBlock={vi.fn()}
        />
      );
    });

    const removeCol1Btn = container.querySelector<HTMLButtonElement>(
      'button[aria-label^="Remove column 1"]'
    );
    expect(removeCol1Btn).not.toBeNull();

    await act(async () => {
      removeCol1Btn?.click();
    });

    expect(onRemoveColumn).toHaveBeenCalledWith(0);
  });

  it('offers the shared block labels in the add-block menu', async () => {
    await act(async () => {
      root.render(
        <RowBlockEditor
          currentBlock={sampleRow}
          onMoveColumn={vi.fn()}
          onUpdateLeaf={vi.fn()}
          onAddColumn={vi.fn()}
          onRemoveColumn={vi.fn()}
          onAddBlock={vi.fn()}
          onReorderBlock={vi.fn()}
          onRemoveBlock={vi.fn()}
        />
      );
    });

    // One block inventory: the row menu reads the same definitions as the
    // slash menu and the type menu, so an author sees one name per block.
    const labels = [...container.querySelectorAll('select option')].map((option) =>
      option.textContent?.trim()
    );
    expect(labels).toContain('Text');
    expect(labels).toContain('Bulleted list');
    expect(labels).toContain('Call to action');
    expect(labels).not.toContain('Paragraph');
  });

  it('requires confirmation before deleting a child block inside a column', async () => {
    const onRemoveBlock = vi.fn();

    await act(async () => {
      root.render(
        <RowBlockEditor
          currentBlock={sampleRow}
          onMoveColumn={vi.fn()}
          onUpdateLeaf={vi.fn()}
          onAddColumn={vi.fn()}
          onRemoveColumn={vi.fn()}
          onAddBlock={vi.fn()}
          onReorderBlock={vi.fn()}
          onRemoveBlock={onRemoveBlock}
        />
      );
    });

    const deleteBlockBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete Left Column Text"]'
    );
    expect(deleteBlockBtn).not.toBeNull();

    // Click delete block to enter confirmation mode
    await act(async () => {
      deleteBlockBtn?.click();
    });

    expect(container.textContent).toContain('Delete Left Column Text?');
    expect(onRemoveBlock).not.toHaveBeenCalled();

    // Click confirm Delete
    const confirmBtn = Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent === 'Delete'
    );
    expect(confirmBtn).toBeDefined();

    await act(async () => {
      confirmBtn?.click();
    });

    expect(onRemoveBlock).toHaveBeenCalledWith('p-1');
  });
});
