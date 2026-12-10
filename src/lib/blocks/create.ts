import {
  type Block,
  type CalloutTone,
  type ContentBlock,
  type LeafBlockType,
  nextBlockId,
  type RowBlock,
  type RowColumn,
} from './types';

/** More than three columns stop being readable at the composer's page width. */
export const MAX_ROW_COLUMNS = 3;
export const MIN_ROW_COLUMNS = 1;

/** Block types an author can add. `unsupported` is a parse fallback, not a choice. */
export type InsertableBlockType = Exclude<LeafBlockType, 'unsupported'>;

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
 * How much starter copy a new block carries.
 *
 * `sample` seeds example text for the visual composer, where a block is added
 * beside existing layout and its shape should be visible immediately. `blank`
 * is for the inline editor, where the caret lands in the new block and typed
 * copy must not have to replace a placeholder. They differ in content only;
 * the type, its fields and its serializer are the same block.
 */
export type ContentBlockSeed = 'sample' | 'blank';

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
  const blank = seed === 'blank';
  switch (type) {
    case 'paragraph':
      return { id, type: 'paragraph', html: blank ? '' : 'Add section copy here...' };
    case 'heading':
      return { id, type: 'heading', level: 2, html: blank ? '' : 'New Section Heading' };
    case 'bulletList':
      return {
        id,
        type: 'bulletList',
        items: blank ? [''] : ['Action item 1', 'Action item 2'],
      };
    case 'orderedList':
      return {
        id,
        type: 'orderedList',
        items: blank ? [''] : ['Step 1', 'Step 2'],
      };
    case 'table':
      return {
        id,
        type: 'table',
        head: blank ? ['Column 1', 'Column 2'] : ['Column A', 'Column B'],
        rows: blank
          ? [['', '']]
          : [
              ['Row 1', 'Row 1'],
              ['Row 2', 'Row 2'],
            ],
      };
    case 'callout':
      return {
        id,
        type: 'callout',
        tone,
        html: blank ? '' : 'Important civic action note.',
      };
    case 'image':
      return {
        id,
        type: 'image',
        src: '',
        alt: blank ? '' : 'Image description',
        caption: '',
        width: null,
        height: null,
      };
    case 'button':
      return blank
        ? { id, type: 'button', label: 'Learn more', href: '/contact' }
        : { id, type: 'button', label: 'Take Action', href: '/take-action' };
    case 'quote':
      return { id, type: 'quote', html: blank ? '' : 'Inspiring constituent quote.' };
    case 'divider':
      return { id, type: 'divider' };
    case 'code':
      return { id, type: 'code', text: blank ? '' : '// inline code block' };
  }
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
