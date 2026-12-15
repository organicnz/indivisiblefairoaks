// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  addRowColumn,
  addRowLeaf,
  createContentBlock,
  createRowBlock,
  type RowBlock,
  removeRowColumn,
  removeRowLeaf,
  reorderRowLeaf,
} from '@/lib/blocks';

/**
 * Two columns: a paragraph then a heading on the left, a quote on the right.
 * The ids are stable so a test can name the block it moved.
 */
function rowWithBlocks(): RowBlock {
  const row = createRowBlock('row', 2);
  row.columns[0].blocks = [
    createContentBlock('paragraph', { id: 'p1' }),
    createContentBlock('heading', { id: 'h1' }),
  ];
  row.columns[1].blocks = [createContentBlock('quote', { id: 'q1' })];
  return row;
}

describe('addRowColumn', () => {
  it('appends an empty column without changing the original row', () => {
    const row = createRowBlock('row', 2);
    const columns = addRowColumn(row.columns);

    expect(row.columns).toHaveLength(2);
    expect(columns).not.toBeNull();
    expect(columns).toHaveLength(3);
    expect(columns?.[2].blocks).toEqual([]);
    expect(columns?.[2].id).not.toBe(row.columns[0].id);
  });

  it('refuses a fourth column', () => {
    const row = createRowBlock('row', 3);
    expect(addRowColumn(row.columns)).toBeNull();
  });
});

describe('removeRowColumn', () => {
  it('merges the removed column into the left neighbour', () => {
    const row = rowWithBlocks();
    const columns = removeRowColumn(row.columns, 1);

    expect(row.columns).toHaveLength(2);
    expect(columns).toHaveLength(1);
    expect(columns?.[0].blocks.map((block) => block.id)).toEqual(['p1', 'h1', 'q1']);
  });

  it('merges the first column into the right neighbour', () => {
    const row = rowWithBlocks();
    // A three-column row makes the first column's merge direction observable.
    row.columns.splice(1, 0, {
      id: 'col-middle',
      blocks: [createContentBlock('button', { id: 'b1' })],
    });

    const columns = removeRowColumn(row.columns, 0);

    expect(columns).toHaveLength(2);
    expect(columns?.[0].blocks.map((block) => block.id)).toEqual(['p1', 'h1', 'b1']);
    expect(columns?.[1].blocks.map((block) => block.id)).toEqual(['q1']);
  });

  it('refuses the one-column floor and an out-of-range index', () => {
    const one = createRowBlock('row', 1);
    expect(removeRowColumn(one.columns, 0)).toBeNull();
    expect(removeRowColumn(rowWithBlocks().columns, 9)).toBeNull();
  });
});

describe('addRowLeaf', () => {
  it('appends a sample block to the chosen column only', () => {
    const row = rowWithBlocks();
    const columns = addRowLeaf(row.columns, 1, 'button');

    expect(row.columns[1].blocks).toHaveLength(1);
    expect(columns).not.toBeNull();
    expect(columns?.[1].blocks).toHaveLength(2);
    expect(columns?.[1].blocks[1]).toMatchObject({ type: 'button', label: 'Take Action' });
    expect(columns?.[0]).toBe(row.columns[0]);
  });

  it('returns null for an unknown column', () => {
    expect(addRowLeaf(rowWithBlocks().columns, 9, 'paragraph')).toBeNull();
  });
});

describe('reorderRowLeaf', () => {
  it('moves a block within its own column', () => {
    const row = rowWithBlocks();
    const columns = reorderRowLeaf(row.columns, 0, 'p1', 1);

    expect(columns?.[0].blocks.map((block) => block.id)).toEqual(['h1', 'p1']);
    expect(columns?.[1]).toBe(row.columns[1]);
  });

  it('returns null for a no-op, an invalid target or an unknown column', () => {
    const row = rowWithBlocks();
    expect(reorderRowLeaf(row.columns, 0, 'p1', 0)).toBeNull();
    expect(reorderRowLeaf(row.columns, 0, 'p1', 2)).toBeNull();
    expect(reorderRowLeaf(row.columns, 4, 'p1', 0)).toBeNull();
    expect(reorderRowLeaf(row.columns, 0, 'missing', 1)).toBeNull();
  });
});

describe('removeRowLeaf', () => {
  it('removes a block from whichever column holds it', () => {
    const row = rowWithBlocks();
    const columns = removeRowLeaf(row.columns, 'q1');

    expect(row.columns[1].blocks).toHaveLength(1);
    expect(columns?.[1].blocks).toEqual([]);
  });

  it('returns null when no block has that id', () => {
    expect(removeRowLeaf(rowWithBlocks().columns, 'missing')).toBeNull();
  });
});
