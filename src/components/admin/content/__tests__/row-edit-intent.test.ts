// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { rowLeafEditIntent } from '@/components/admin/content/row-edit-intent';
import { createContentBlock, createRowBlock, type RowBlock } from '@/lib/blocks';

function rowWithLeaves(): RowBlock {
  const row = createRowBlock('row-1', 2);
  const [left, right] = row.columns;
  if (!left || !right) throw new Error('expected two columns');
  const first = createContentBlock('paragraph', { id: 'p1' });
  const second = createContentBlock('paragraph', { id: 'p2' });
  if (first.type !== 'paragraph' || second.type !== 'paragraph') {
    throw new Error('expected paragraphs');
  }
  first.html = '<p>First</p>';
  second.html = '<p>Second</p>';
  left.blocks.push(first);
  right.blocks.push(second);
  return row;
}

describe('rowLeafEditIntent', () => {
  it('coalesces one leaf content edit under the top-level key', () => {
    const before = rowWithLeaves();
    const after = structuredClone(before);
    const paragraph = after.columns[0]?.blocks[0];
    if (!paragraph || paragraph.type !== 'paragraph') throw new Error('expected a paragraph');
    paragraph.html = '<p>Edited</p>';

    expect(rowLeafEditIntent(before, after)).toBe('type:p1');
  });

  it('returns null for structural edits, so each stays its own undo step', () => {
    const before = rowWithLeaves();

    const addedColumn = {
      ...before,
      columns: [...before.columns, { id: 'column-3', blocks: [] }],
    };
    expect(rowLeafEditIntent(before, addedColumn)).toBeNull();

    const removedLeaf = structuredClone(before);
    removedLeaf.columns[0]?.blocks.pop();
    expect(rowLeafEditIntent(before, removedLeaf)).toBeNull();

    const movedLeaf = structuredClone(before);
    const left = movedLeaf.columns[0];
    const right = movedLeaf.columns[1];
    if (!left || !right) throw new Error('expected two columns');
    const [leaf] = left.blocks.splice(0, 1);
    if (!leaf) throw new Error('expected a leaf');
    right.blocks.push(leaf);
    expect(rowLeafEditIntent(before, movedLeaf)).toBeNull();
  });

  it('returns null for reordered columns, a changed column id, multiple leaves, or no edit', () => {
    const before = rowWithLeaves();

    const reordered = structuredClone(before);
    reordered.columns.reverse();
    expect(rowLeafEditIntent(before, reordered)).toBeNull();

    const changedColumnId = structuredClone(before);
    const firstColumn = changedColumnId.columns[0];
    if (!firstColumn) throw new Error('expected a column');
    firstColumn.id = 'column-renamed';
    expect(rowLeafEditIntent(before, changedColumnId)).toBeNull();

    const bothLeaves = structuredClone(before);
    const left = bothLeaves.columns[0]?.blocks[0];
    const right = bothLeaves.columns[1]?.blocks[0];
    if (!left || left.type !== 'paragraph' || !right || right.type !== 'paragraph') {
      throw new Error('expected two paragraphs');
    }
    left.html = '<p>One</p>';
    right.html = '<p>Two</p>';
    expect(rowLeafEditIntent(before, bothLeaves)).toBeNull();

    expect(rowLeafEditIntent(before, structuredClone(before))).toBeNull();
  });
});
