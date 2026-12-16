// @vitest-environment jsdom-same-realm
'use client';

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TableBlockEditor } from '@/components/visual-edit/composer/content/TableBlockEditor';
import { type Block, serializeBlocks } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function TableHarness({
  initial,
  onChange,
}: {
  initial: Extract<Block, { type: 'table' }>;
  onChange?: (block: Extract<Block, { type: 'table' }>) => void;
}) {
  const [block, setBlock] = useState(initial);

  const handleSetBlock = (next: Block) => {
    if (next.type === 'table') {
      setBlock(next);
      onChange?.(next);
    }
  };

  return <TableBlockEditor currentBlock={block} setCurrentBlock={handleSetBlock} />;
}

describe('TableBlockEditor Atomic Operations', () => {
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
    vi.restoreAllMocks();
  });

  it('renders table columns and data rows in visual mode by default', async () => {
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['Event', 'Location', 'Date'],
      rows: [
        ['Rally', 'Fair Oaks Park', 'Nov 5'],
        ['Town Hall', 'Community Center', 'Nov 12'],
      ],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} />);
    });

    expect(container.textContent).toContain('Table Columns');
    expect(container.textContent).toContain('Table Data Rows');
    expect(container.textContent).toContain('3 cols');
    expect(container.textContent).toContain('2 rows');

    // Column headings and body cells are rich-text surfaces, not text inputs.
    const cells = container.querySelectorAll('[contenteditable="true"]');
    expect(cells.length).toBeGreaterThanOrEqual(9);
  });

  it('atomically adds a column and appends blank cells to every row', async () => {
    const committed: Extract<Block, { type: 'table' }>[] = [];
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['Col A', 'Col B'],
      rows: [
        ['1', '2'],
        ['3', '4'],
      ],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} onChange={(b) => committed.push(b)} />);
    });

    const addColBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add table column"]'
    );
    expect(addColBtn).not.toBeNull();

    await act(async () => {
      addColBtn?.click();
    });

    const last = committed.at(-1);
    expect(last?.head).toEqual(['Col A', 'Col B', 'Column 3']);
    expect(last?.rows).toEqual([
      ['1', '2', ''],
      ['3', '4', ''],
    ]);
  });

  it('atomically deletes a column and removes the corresponding cell across all rows', async () => {
    const committed: Extract<Block, { type: 'table' }>[] = [];
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['First', 'Middle', 'Last'],
      rows: [
        ['John', 'Q', 'Public'],
        ['Jane', 'X', 'Doe'],
      ],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} onChange={(b) => committed.push(b)} />);
    });

    // Delete middle column (index 1) with confirmation
    const deleteCol2Btn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete column 2"]'
    );
    expect(deleteCol2Btn).not.toBeNull();

    await act(async () => {
      deleteCol2Btn?.click();
    });

    // Confirm step
    const confirmColBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Delete'
    );
    expect(confirmColBtn).toBeDefined();

    await act(async () => {
      confirmColBtn?.click();
    });

    const last = committed.at(-1);
    expect(last?.head).toEqual(['First', 'Last']);
    expect(last?.rows).toEqual([
      ['John', 'Public'],
      ['Jane', 'Doe'],
    ]);
  });

  it('disables column deletion when only 1 column remains', async () => {
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['Only Column'],
      rows: [['Cell 1']],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} />);
    });

    const deleteColBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete column 1"]'
    );
    expect(deleteColBtn).not.toBeNull();
    expect(deleteColBtn?.disabled).toBe(true);
  });

  it('atomically adds and removes rows with confirmation and allows cell editing', async () => {
    const committed: Extract<Block, { type: 'table' }>[] = [];
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['Name', 'Role'],
      rows: [['Alice', 'Organizer']],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} onChange={(b) => committed.push(b)} />);
    });

    // Add Row
    const addRowBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add table row"]'
    );
    expect(addRowBtn).not.toBeNull();

    await act(async () => {
      addRowBtn?.click();
    });

    expect(committed.at(-1)?.rows).toHaveLength(2);
    expect(committed.at(-1)?.rows[1]).toEqual(['', '']);

    // Delete row 1 (the original Alice row) - click idle button
    const deleteRow1Btn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Delete row 1"]'
    );
    expect(deleteRow1Btn).not.toBeNull();

    await act(async () => {
      deleteRow1Btn?.click();
    });

    // Confirm step
    const confirmRowBtn = Array.from(container.querySelectorAll('button')).find(
      (b) => b.textContent === 'Delete'
    );
    expect(confirmRowBtn).toBeDefined();

    await act(async () => {
      confirmRowBtn?.click();
    });

    expect(committed.at(-1)?.rows).toHaveLength(1);
    expect(committed.at(-1)?.rows[0]).toEqual(['', '']);
  });

  it('moves between adjacent studio row cells with Tab and leaves column controls reachable', async () => {
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['Event', 'Location'],
      rows: [
        ['Rally', 'Fair Oaks Park'],
        ['Town Hall', 'Community Center'],
      ],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} />);
    });

    const headerOne = container.querySelector<HTMLElement>(
      '[contenteditable="true"][aria-label="Column 1 header"]'
    );
    const headerTwo = container.querySelector<HTMLElement>(
      '[contenteditable="true"][aria-label="Column 2 header"]'
    );
    const rowEvent = container.querySelector<HTMLElement>(
      '[contenteditable="true"][aria-label="Row 1 Event"]'
    );
    const rowLocation = container.querySelector<HTMLElement>(
      '[contenteditable="true"][aria-label="Row 1 Location"]'
    );
    if (!headerOne || !headerTwo || !rowEvent || !rowLocation) {
      throw new Error('No studio cells');
    }

    await act(async () => rowEvent.focus());
    let forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    await act(async () => rowEvent.dispatchEvent(forward));
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(rowLocation);

    const backward = new KeyboardEvent('keydown', {
      key: 'Tab',
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    await act(async () => rowLocation.dispatchEvent(backward));
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(rowEvent);

    // Column reorder/delete buttons sit between header cells, so Tab must not
    // consume the key and must leave the control in normal focus order.
    await act(async () => headerOne.focus());
    forward = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    await act(async () => headerOne.dispatchEvent(forward));
    expect(forward.defaultPrevented).toBe(false);
    expect(container.querySelector('button[aria-label="Delete column 1"]')).not.toBeNull();
    expect(document.activeElement).not.toBe(headerTwo);
  });

  it('keeps inline formatting in a cell and leaves its neighbours alone', async () => {
    const committed: Extract<Block, { type: 'table' }>[] = [];
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['<strong>Name</strong>', 'Role'],
      rows: [['<strong>Alice</strong> and <em>ready</em>', '<em>Organizer</em>']],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} onChange={(b) => committed.push(b)} />);
    });

    const cell = container.querySelector<HTMLElement>(
      '[contenteditable="true"][aria-label="Row 1 Name"]'
    );
    if (!cell) throw new Error('No rich-text cell');
    expect(cell.innerHTML).toBe('<strong>Alice</strong> and <em>ready</em>');
    // A rich heading is a cell, not markup in a row label or accessible name.
    expect(container.textContent).not.toContain('<strong>Name</strong>');
    expect(container.textContent).toContain('Name:');

    await act(async () => {
      cell.innerHTML = '<strong>Alice B.</strong> and <em>ready</em> with <a href="/news">news</a>';
      cell.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(committed.at(-1)?.rows[0]).toEqual([
      '<strong>Alice B.</strong> and <em>ready</em> with <a href="/news">news</a>',
      '<em>Organizer</em>',
    ]);

    const last = committed.at(-1);
    if (!last) throw new Error('No committed table');
    expect(serializeBlocks([last])).toContain(
      '<td><strong>Alice B.</strong> and <em>ready</em> with <a href="/news">news</a></td>'
    );
  });

  it('reorders rows up and down correctly', async () => {
    const committed: Extract<Block, { type: 'table' }>[] = [];
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['Step'],
      rows: [['Step 1'], ['Step 2'], ['Step 3']],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} onChange={(b) => committed.push(b)} />);
    });

    // Move row 2 up to position 1
    const moveRow2UpBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Move row 2 up"]'
    );
    expect(moveRow2UpBtn).not.toBeNull();

    await act(async () => {
      moveRow2UpBtn?.click();
    });

    expect(committed.at(-1)?.rows).toEqual([['Step 2'], ['Step 1'], ['Step 3']]);
  });

  it('switches to Raw CSV mode and allows bulk text editing', async () => {
    const committed: Extract<Block, { type: 'table' }>[] = [];
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['City', 'Zip'],
      rows: [['Fair Oaks', '95628']],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} onChange={(b) => committed.push(b)} />);
    });

    // Click Raw CSV button
    const rawModeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Raw CSV')
    );
    expect(rawModeBtn).toBeDefined();

    await act(async () => {
      rawModeBtn?.click();
    });

    expect(container.textContent).toContain('Table Columns (plain text, comma-separated)');

    // Edit CSV rows
    const textareas = container.querySelectorAll<HTMLTextAreaElement>('textarea');
    expect(textareas.length).toBeGreaterThanOrEqual(1);

    const rowsTextarea = textareas[textareas.length - 1];
    await act(async () => {
      const setVal = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set;
      setVal?.call(rowsTextarea, 'Carmichael, 95608\nFair Oaks, 95628');
      rowsTextarea.dispatchEvent(new Event('input', { bubbles: true }));
      rowsTextarea.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(committed.at(-1)?.rows).toEqual([
      ['Carmichael', '95608'],
      ['Fair Oaks', '95628'],
    ]);
  });

  it('reorders columns left and right with move buttons', async () => {
    const committed: Extract<Block, { type: 'table' }>[] = [];
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['Col A', 'Col B', 'Col C'],
      rows: [
        ['1A', '1B', '1C'],
        ['2A', '2B', '2C'],
      ],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} onChange={(b) => committed.push(b)} />);
    });

    // Move Col B left to position 0
    const moveColBLeftBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Move column 2 left"]'
    );
    expect(moveColBLeftBtn).not.toBeNull();

    await act(async () => {
      moveColBLeftBtn?.click();
    });

    expect(committed.at(-1)?.head).toEqual(['Col B', 'Col A', 'Col C']);
    expect(committed.at(-1)?.rows).toEqual([
      ['1B', '1A', '1C'],
      ['2B', '2A', '2C'],
    ]);

    // Move Col B (now at index 0) right to position 1
    const moveColBRightBtn = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Move column 1 right"]'
    );
    expect(moveColBRightBtn).not.toBeNull();

    await act(async () => {
      moveColBRightBtn?.click();
    });

    expect(committed.at(-1)?.head).toEqual(['Col A', 'Col B', 'Col C']);
    expect(committed.at(-1)?.rows).toEqual([
      ['1A', '1B', '1C'],
      ['2A', '2B', '2C'],
    ]);
  });

  it('reorders columns via drag and drop', async () => {
    const committed: Extract<Block, { type: 'table' }>[] = [];
    const tableBlock: Extract<Block, { type: 'table' }> = {
      id: 'tbl-1',
      type: 'table',
      head: ['Col 1', 'Col 2', 'Col 3'],
      rows: [
        ['R1C1', 'R1C2', 'R1C3'],
        ['R2C1', 'R2C2', 'R2C3'],
      ],
    };

    await act(async () => {
      root.render(<TableHarness initial={tableBlock} onChange={(b) => committed.push(b)} />);
    });

    const dragHandle1 = container.querySelector<HTMLSpanElement>(
      'span[title="Drag Column #1 to reorder"]'
    );
    expect(dragHandle1).not.toBeNull();

    const col3 = container.querySelector('[data-testid="table-col-2"]');
    expect(col3).not.toBeNull();

    // Drag Col 1 onto Col 3
    const startEvent = new Event('dragstart', { bubbles: true, cancelable: true });
    Object.defineProperty(startEvent, 'dataTransfer', {
      value: { setData: vi.fn(), effectAllowed: 'all' },
    });
    const overEvent = new Event('dragover', { bubbles: true, cancelable: true });
    Object.defineProperty(overEvent, 'dataTransfer', { value: { dropEffect: 'none' } });
    const dropEvent = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(dropEvent, 'dataTransfer', {
      value: { getData: (k: string) => (k === 'text/plain' ? '0' : '') },
    });

    await act(async () => {
      dragHandle1?.dispatchEvent(startEvent);
      col3?.dispatchEvent(overEvent);
      col3?.dispatchEvent(dropEvent);
    });

    expect(committed.at(-1)?.head).toEqual(['Col 2', 'Col 3', 'Col 1']);
    expect(committed.at(-1)?.rows).toEqual([
      ['R1C2', 'R1C3', 'R1C1'],
      ['R2C2', 'R2C3', 'R2C1'],
    ]);
  });
});
