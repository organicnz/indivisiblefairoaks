import { MAX_ROW_COLUMNS } from './create';
import {
  type BlockParseContext,
  isTextualLeafBlock,
  isTransientLeafBlock,
  leafBlockText,
  parseLeafBlock,
} from './definitions';
import { parseFallbackDocument } from './html-fallback';
import { mergeBlockShells } from './save-shape';
import { isBlockEmpty } from './serialize';
import { isStructuralBlockClass } from './structural-classes';
import {
  type Block,
  type BlockShell,
  CALLOUT_TONES,
  type ContentBlock,
  nextBlockId,
  ROW_CLASS,
  ROW_COLUMN_CLASS,
  type RowColumn,
} from './types';

/**
 * `content.body` holds HTML that a human edited in some other tool, and for
 * this project specifically a Google Sites export. The parser therefore has two
 * jobs that pull in opposite directions: recognise the editor's own vocabulary so
 * a round trip is lossless, and degrade gracefully for everything it does not
 * recognise so that opening and saving a migrated page never destroys it.
 *
 * Everything the parser does not recognise becomes an `unsupported` block that
 * holds its original HTML verbatim. Each leaf type's recogniser lives on its
 * definition; this file owns only the container, the wrapper and the fallback.
 */

function hasClass(el: Element, name: string): boolean {
  return el.classList.contains(name);
}

function classTokens(el: Element): string[] {
  return [...el.classList];
}

/**
 * The design a live element carries, in the shape the model stores.
 *
 * Structural `cw-*` classes are excluded: they are how the parser recognises
 * the type, and the serializer re-emits them from the type. Everything else on
 * the root — design utilities, the compiler's theme tokens, an anchor id and
 * inline CSS — belongs to the block, on the element the browser actually
 * renders. This is the reader half of the own-the-root rule.
 */
function readElementShell(el: Element): BlockShell | undefined {
  const className = classTokens(el)
    .filter((token) => !isStructuralBlockClass(token))
    .join(' ');
  const anchorId = el.id || undefined;
  const style = el.getAttribute('style') || undefined;
  if (!className && !anchorId && !style) return undefined;
  return {
    ...(className ? { className } : {}),
    ...(anchorId ? { anchorId } : {}),
    ...(style ? { style } : {}),
  };
}

/**
 * True for nodes that carry no layout meaning between blocks: whitespace and
 * comments. Google Sites exports are full of blank lines and `<!-- -->`.
 */
const NODE_ELEMENT = 1;
const NODE_TEXT = 3;
const NODE_COMMENT = 8;

function isIgnorableNode(node: Node): boolean {
  if (node.nodeType === NODE_COMMENT) return true;
  if (node.nodeType === NODE_TEXT) return (node.textContent ?? '').trim() === '';
  return false;
}

/**
 * A row and its columns.
 *
 * The column count is read from the columns that exist, not from `cw-row--N`:
 * markup that disagrees with itself has one honest answer, and it is the cells.
 * A `.cw-row` with no `.cw-column` children is malformed rather than empty;
 * preserving it as `unsupported` is how the editor refuses to delete a layout
 * it does not understand.
 *
 * Columns parse with `allowRows: false`. A nested row is real content, so it is
 * preserved verbatim as `unsupported` — visible, editable as raw HTML, and free
 * of a second level the model cannot represent.
 */
function parseRow(el: Element): Block {
  /*
   * Only columns — and whitespace or comments — may be direct children.
   *
   * A stray paragraph or a bare sentence between columns is not something the
   * row model can represent, and dropping it on the next save would delete
   * authored copy the admin never asked to remove. Preserving the whole row as
   * raw markup keeps the content visible and round-trips it verbatim, which is
   * the parser's rule for every other shape it does not understand.
   */
  const hasUnexpectedChild = [...el.childNodes].some(
    (node) =>
      !isIgnorableNode(node) &&
      (node.nodeType !== NODE_ELEMENT || !hasClass(node as Element, ROW_COLUMN_CLASS))
  );
  const columnElements = [...el.children].filter((child) => hasClass(child, ROW_COLUMN_CLASS));
  /*
   * The column bound is part of the model, not only of the editor's controls.
   * A fourth column has no stylesheet rule, so it would render as a two-column
   * grid while the editor claimed four — preserving the markup is more honest
   * than loading a layout the renderer cannot paint.
   */
  if (
    columnElements.length === 0 ||
    columnElements.length > MAX_ROW_COLUMNS ||
    hasUnexpectedChild
  ) {
    return { id: nextBlockId(), type: 'unsupported', html: el.outerHTML };
  }

  const columns: RowColumn[] = columnElements.map((columnEl) => {
    const blocks: Block[] = [];
    parseFragment(columnEl, blocks, { allowRows: false });
    // `allowRows: false` replaces any row with an unsupported block, so this is
    // the one place the runtime invariant is stronger than the local type.
    return { id: nextBlockId(), blocks: blocks as ContentBlock[] };
  });

  const shell = readElementShell(el);
  return {
    id: nextBlockId(),
    type: 'row',
    columns,
    ...(shell ? { shell } : {}),
  };
}

const parseContext: BlockParseContext = {
  nextId: nextBlockId,
  readShell: readElementShell,
};

function parseElement(el: Element): Block | Block[] | null {
  const tag = el.tagName.toLowerCase();

  if (hasClass(el, ROW_CLASS)) return parseRow(el);

  const leaf = parseLeafBlock(el, parseContext);
  if (leaf) return leaf;

  if (tag === 'div') {
    // A div holding a single block-level child is a wrapper, not a block. If the
    // wrapper carries a design — the previous composer's shape for a list,
    // figure, table, divider or button — lift it onto the block's own root. That
    // is the migration: the div's classes are the block's classes, and the next
    // save writes them on an element that is allowed to carry them.
    const childElements = [...el.children];
    if (childElements.length === 1) {
      const only = childElements[0];
      const parsed = parseElement(only);
      if (parsed && !Array.isArray(parsed) && parsed.type !== 'unsupported') {
        const outer = readElementShell(el);
        return outer ? { ...parsed, shell: mergeBlockShells(parsed.shell, outer) } : parsed;
      }
    }
    return { id: nextBlockId(), type: 'unsupported', html: el.outerHTML };
  }

  // Anything else: preserve verbatim rather than guess.
  return { id: nextBlockId(), type: 'unsupported', html: el.outerHTML };
}

function parseFragment(
  root: ParentNode,
  out: Block[],
  options: { allowRows?: boolean } = {}
): void {
  const allowRows = options.allowRows ?? true;
  for (const node of Array.from(root.childNodes)) {
    if (isIgnorableNode(node)) continue;
    if (node.nodeType !== NODE_ELEMENT) {
      // Bare text at block level — a plain paragraph from a text-only migration.
      const text = (node.textContent ?? '').trim();
      if (text) out.push({ id: nextBlockId(), type: 'paragraph', html: escapeText(text) });
      continue;
    }
    const parsed = parseElement(node as Element);
    if (!parsed) continue;
    const items = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of items) {
      if (!allowRows && item.type === 'row') {
        // Keep the nested row's exact source, not a re-serialised copy: the
        // point of preserving it is that a save writes back what was there.
        out.push({
          id: nextBlockId(),
          type: 'unsupported',
          html: (node as Element).outerHTML,
        });
      } else {
        out.push(item);
      }
    }
  }
}

function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Parse stored HTML into the editor's block model.
 *
 * The input is expected to have been through `sanitizeWPContent` already (the
 * editor always saves sanitized markup), but the parser is defensive about
 * unknown elements regardless, so it is safe to point at raw migrated content.
 */
export function parseHtml(html: string): Block[] {
  if (!html?.trim()) return [emptyParagraph()];

  // The browser has DOMParser. Server actions and node-environment tests do
  // not, so they use the shared fallback tree. Both feed `parseFragment`, and
  // every block definition's `parse` runs unchanged on either root.
  const root: ParentNode =
    typeof DOMParser === 'undefined'
      ? parseFallbackDocument(html)
      : new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body;
  const blocks: Block[] = [];
  parseFragment(root, blocks);

  // The sanitizer deletes empty paragraphs, so a document can legitimately
  // arrive with none. The editor still needs one block to type into, but it is
  // not part of the document, which is why `isTransient` marks it — saving
  // before anything is typed must not create a page out of nothing.
  if (blocks.length === 0) return [emptyParagraph()];
  return blocks;
}

function emptyParagraph(): Block {
  return { id: nextBlockId(), type: 'paragraph', html: '' };
}

/** A block that should be dropped on save because nothing has been written yet. */
export function isTransient(block: Block): boolean {
  if (block.type === 'row') return false;
  return isTransientLeafBlock(block);
}

export function blockText(block: Block): string {
  if (block.type === 'row') {
    return block.columns
      .flatMap((column) => column.blocks.map(blockText))
      .filter(Boolean)
      .join(' ');
  }
  return leafBlockText(block);
}

/** Narrows to the blocks whose content is a run of inline HTML. */
export type TextualBlock = Extract<Block, { html: string }>;

export function isTextualBlock(block: Block): block is TextualBlock {
  return block.type !== 'row' && isTextualLeafBlock(block);
}

export { CALLOUT_TONES, isBlockEmpty };
