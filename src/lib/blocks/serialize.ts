import { isLeafBlockPopulated, renderLeafBlock } from './definitions';
import { rootAttributes } from './render-utils';
import { structuralClassesForBlock } from './structural';
import { type Block, CALLOUT_TONES, type CalloutTone, ROW_COLUMN_CLASS } from './types';

export { blockRootPresentation, escapeHtmlAttr, escapeHtmlText } from './render-utils';
export { stripTags } from './text';

/**
 * The inside of a row: its columns, and whatever each column holds.
 *
 * Columns are structural, so their class is written here and never stored in
 * the row's design shell. A column cannot hold a row (`ContentBlock` has no row
 * member), which is the one-level bound made unrepresentable.
 */
function serializeRowContent(row: Extract<Block, { type: 'row' }>): string {
  return row.columns
    .map(
      (column) =>
        `<div class="${ROW_COLUMN_CLASS}">${column.blocks.map(serializeBlock).join('')}</div>`
    )
    .join('');
}

/**
 * Render one block to the exact HTML persisted in `content.body`.
 *
 * A leaf block delegates to its definition — the same object that owns its
 * schema, validation, starter content and editor. The row is the one container,
 * and it is the only type that recurses into other blocks.
 */
function serializeBlock(block: Block): string {
  if (block.type === 'row') {
    return `<div${rootAttributes(block, structuralClassesForBlock(block))}>${serializeRowContent(block)}</div>`;
  }
  return renderLeafBlock(block);
}

/**
 * Whether a block should be emitted at all.
 *
 * Empty text blocks are scaffolding and are dropped; a row is not, because its
 * columns are a layout decision rather than copy. An empty *column* inside a
 * row is always emitted, so a deliberate blank column keeps its place in the
 * grid instead of collapsing the layout.
 */
function hasMeaningfulContent(block: Block): boolean {
  if (block.type === 'row') {
    /*
     * A row survives an empty save, unlike an empty paragraph.
     *
     * Its columns are authored structure, not copy: an admin who creates a
     * three-column layout and applies the design before filling it has still
     * made a decision, and dropping the row because no child has text yet makes
     * that decision disappear. An empty grid renders nothing, so keeping it
     * costs the page nothing — while losing it costs the admin the layout.
     */
    return block.columns.length > 0;
  }
  return isLeafBlockPopulated(block);
}

/**
 * Render a block list to the HTML stored in `content.body`.
 *
 * Empty text blocks are dropped rather than emitted: `sanitizeWPContent` removes
 * bare `<p></p>` (step 8), so persisting one would produce markup that reads back
 * with a block missing — the editor would silently shift under the author. A
 * document of nothing but empty paragraphs is emitted as a single empty `<p>` so
 * the page renders and the editor has somewhere to put the cursor.
 */
export function meaningfulBlocks(blocks: Block[]): Block[] {
  return blocks.filter(hasMeaningfulContent);
}

export function serializeBlocks(blocks: Block[]): string {
  const meaningful = meaningfulBlocks(blocks);

  if (meaningful.length === 0) return '<p></p>';
  return meaningful.map(serializeBlock).join('');
}

/**
 * True when a block carries no authorable content.
 *
 * The design shell is deliberately ignored: an empty paragraph with a nice
 * border is still empty, and the save drops it. Testing the serialized markup
 * with the shell removed is what keeps this answer the same as the save's. A
 * row is the exception in the other direction: its columns are authored layout,
 * so an empty row is kept and this reports false.
 */
export function isBlockEmpty(block: Block): boolean {
  return serializeBlocks([{ ...block, shell: undefined }]) === '<p></p>';
}

export function isCalloutTone(value: string): value is CalloutTone {
  return (CALLOUT_TONES as readonly string[]).includes(value);
}
