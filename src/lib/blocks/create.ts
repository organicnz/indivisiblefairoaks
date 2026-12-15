import { type BlockCreateSeed, createLeafBlock, type InsertableBlockType } from './definitions';
import {
  type Block,
  type CalloutTone,
  type ContentBlock,
  nextBlockId,
  type RowBlock,
  type RowColumn,
} from './types';

/** More than three columns stop being readable at the composer's page width. */
export const MAX_ROW_COLUMNS = 3;
export const MIN_ROW_COLUMNS = 1;

/** Block types an author can add. `unsupported` is a parse fallback, not a choice. */
export type { InsertableBlockType } from './definitions';

/**
 * An empty column.
 *
 * The id is generated here rather than by the caller because a row editor
 * creates columns and nested blocks in the same gesture, and a caller that had
 * to remember both would eventually forget one.
 */
export function createRowColumn(blocks: ContentBlock[] = []): RowColumn {
  return { id: nextBlockId(), blocks };
}

/**
 * A row with the requested number of empty columns.
 *
 * Clamped rather than trusted: a count of zero would serialize a grid with no
 * cells, which parses back as a malformed row and becomes unsupported markup.
 * A count above the maximum is almost always a typo for the maximum.
 */
export function createRowBlock(id: string, columnCount = 2): RowBlock {
  const count = Math.min(
    MAX_ROW_COLUMNS,
    Math.max(MIN_ROW_COLUMNS, Number.isFinite(columnCount) ? Math.trunc(columnCount) : 2)
  );
  return {
    id,
    type: 'row',
    columns: Array.from({ length: count }, () => createRowColumn()),
  };
}

/**
 * Append one empty column, or return null at the three-column ceiling.
 *
 * The editor disables its Add control at the ceiling, but the model enforces
 * it too: a caller that forgets the check must not produce a row the parser
 * would reject on the next read.
 */
export function addRowColumn(columns: readonly RowColumn[]): RowColumn[] | null {
  if (columns.length >= MAX_ROW_COLUMNS) return null;
  return [...columns, createRowColumn()];
}

export interface RowColumnRemovalTarget {
  /** The surviving column that receives the removed blocks, after the splice. */
  mergeIndex: number;
  /** The control to focus after removal; null means Add, the only action at the floor. */
  focusColumnId: string | null;
  side: 'left' | 'right';
}

/**
 * Where a removed column's blocks go, and where focus goes after the removal.
 *
 * A column merges left, except the first, which merges right to keep document
 * order. The merge, the Remove control's wording and the focus handoff all read
 * this, so a policy change cannot move the blocks somewhere the editor does not
 * follow. At the one-column floor the surviving Remove control is disabled, so
 * the focus target is Add rather than a column.
 */
export function rowColumnRemovalTarget(
  columns: readonly RowColumn[],
  columnIndex: number
): RowColumnRemovalTarget | null {
  if (columns.length <= MIN_ROW_COLUMNS || columnIndex < 0 || columnIndex >= columns.length) {
    return null;
  }

  const side = columnIndex > 0 ? 'left' : 'right';
  const mergeIndex = side === 'left' ? columnIndex - 1 : 0;
  return {
    mergeIndex,
    focusColumnId:
      columns.length - 1 > MIN_ROW_COLUMNS
        ? (columns[side === 'left' ? mergeIndex : columnIndex + 1]?.id ?? null)
        : null,
    side,
  };
}

/**
 * Remove one column and merge its blocks into the surviving neighbour.
 *
 * The merge side comes from `rowColumnRemovalTarget`, so the result, the
 * control's wording and the focus handoff cannot describe different moves.
 * Returns null for the one-column floor or an out-of-range index.
 */
export function removeRowColumn(
  columns: readonly RowColumn[],
  columnIndex: number
): RowColumn[] | null {
  const removal = rowColumnRemovalTarget(columns, columnIndex);
  if (!removal) return null;

  const next = [...columns];
  const [removed] = next.splice(columnIndex, 1);
  const target = next[removal.mergeIndex];
  if (!removed || !target) return null;

  next[removal.mergeIndex] = {
    ...target,
    blocks:
      removal.side === 'left'
        ? [...target.blocks, ...removed.blocks]
        : [...removed.blocks, ...target.blocks],
  };
  return next;
}

/**
 * Move one column and keep every column's blocks with it.
 *
 * Returns `null` for a move that would not change the row, so the caller can
 * skip the write and the undo step instead of committing an identical row.
 */
export function moveRowColumn(
  columns: readonly RowColumn[],
  fromIndex: number,
  toIndex: number
): RowColumn[] | null {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= columns.length ||
    toIndex >= columns.length
  ) {
    return null;
  }
  const next = [...columns];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Replace one nested leaf block by id.
 *
 * A leaf editor cannot produce a row, so `next` is a `ContentBlock`; every
 * other column is returned untouched, which is what keeps an edit inside one
 * column from re-rendering — or losing the identity of — the rest of the row.
 */
export function updateRowLeaf(
  columns: readonly RowColumn[],
  blockId: string,
  next: ContentBlock
): RowColumn[] {
  return columns.map((column) => ({
    ...column,
    blocks: column.blocks.map((child) => (child.id === blockId ? next : child)),
  }));
}

/**
 * Append one starter block to a column, or return null for an unknown column.
 *
 * The sample seed is the composer's: a new block sits beside existing layout
 * and its shape should be visible immediately. The inline editor asks the
 * factory for a blank seed itself, so this stays a row-only operation.
 */
export function addRowLeaf(
  columns: readonly RowColumn[],
  columnIndex: number,
  kind: InsertableBlockType
): RowColumn[] | null {
  const column = columns[columnIndex];
  if (!column) return null;
  return columns.map((item, index) =>
    index === columnIndex ? { ...item, blocks: [...item.blocks, createContentBlock(kind)] } : item
  );
}

/**
 * Move a leaf block within its own column.
 *
 * Returns null for a no-op or an out-of-range target, so a drag that lands on
 * itself does not create an undo step. Moving between columns is a different
 * operation; this one deliberately keeps the column list unchanged.
 */
export function reorderRowLeaf(
  columns: readonly RowColumn[],
  columnIndex: number,
  blockId: string,
  targetIndex: number
): RowColumn[] | null {
  const column = columns[columnIndex];
  if (!column) return null;
  const from = column.blocks.findIndex((child) => child.id === blockId);
  if (from === -1 || from === targetIndex) return null;
  if (targetIndex < 0 || targetIndex >= column.blocks.length) return null;

  const blocks = [...column.blocks];
  const [moved] = blocks.splice(from, 1);
  blocks.splice(targetIndex, 0, moved);
  return columns.map((item, index) => (index === columnIndex ? { ...item, blocks } : item));
}

/**
 * Remove one leaf block from whichever column holds it.
 *
 * Returns null when the id is not in the row, so a stale click cannot commit
 * an identical row and add an undo step for nothing.
 */
export function removeRowLeaf(columns: readonly RowColumn[], blockId: string): RowColumn[] | null {
  let changed = false;
  const next = columns.map((column) => {
    const blocks = column.blocks.filter((child) => child.id !== blockId);
    if (blocks.length === column.blocks.length) return column;
    changed = true;
    return { ...column, blocks };
  });
  return changed ? next : null;
}

/**
 * How much starter copy a new block carries.
 *
 * `sample` seeds example text for the visual composer, where a block is added
 * beside existing layout and its shape should be visible immediately. `blank`
 * is for the inline editor, where the caret lands in the new block and typed
 * copy must not have to replace a placeholder. They differ in content only;
 * the type, its fields and its serializer are the same block.
 */
export type ContentBlockSeed = BlockCreateSeed;

export interface CreateContentBlockOptions {
  /** Defaults to a fresh session id. */
  id?: string;
  /** `blank` for inline insertion, `sample` for the visual composer. */
  seed?: ContentBlockSeed;
  /** Only callouts use it; ignored by every other type. */
  tone?: CalloutTone;
}

/**
 * The starting content for one insertable block.
 *
 * This used to live in the overlay's Add Block switch and, separately, in the
 * element library, then again in the inline editor. The row editor is another
 * caller. A block whose columns got different defaults from the page is not a
 * second style of block — it is the same block, inserted somewhere else.
 */
export function createContentBlock(
  type: InsertableBlockType,
  { id = nextBlockId(), seed = 'sample', tone = 'info' }: CreateContentBlockOptions = {}
): ContentBlock {
  return createLeafBlock(type, { id, seed, tone });
}

/**
 * Copy a block with new ids all the way down.
 *
 * A shallow `{ ...block, id }` duplicate leaves the row's columns and nested
 * blocks sharing ids with the original. The editor addresses nested blocks by
 * id, so editing the copy would edit the original's child. `handleImportPageJson`
 * has the same problem from the other direction: ids read out of a file can
 * collide with ids already on the page.
 */
export function cloneBlockWithFreshIds(block: Block): Block {
  const id = nextBlockId();
  if (block.type !== 'row') return { ...block, id };
  return {
    ...block,
    id,
    columns: block.columns.map((column) => ({
      id: nextBlockId(),
      blocks: column.blocks.map((child) => ({ ...child, id: nextBlockId() })),
    })),
  };
}

export function isRowBlock(block: Block): block is RowBlock {
  return block.type === 'row';
}
