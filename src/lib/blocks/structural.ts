import { blockDefinitionView } from './definitions';
import { isStructuralBlockClass } from './structural-classes';
import { type Block, ROW_CLASS } from './types';

export { isStructuralBlockClass } from './structural-classes';

/**
 * The inside of a block's opening `<div …>` when the block has one.
 *
 * This is the *reader's* question: a migrated block may start with a wrapper
 * and carry other markup after it, and its attributes are still the wrapper's.
 * The save's stricter question is `isWrappedBlockHtml` — whether the whole
 * document is one div — and the two must not be collapsed: using the strict
 * predicate here would drop the structural classes the parser needs to keep.
 */
export function blockWrapperAttributes(html: string): string | null {
  const opening = html.trim().match(/^<div(?:\s+([^>]*?))?>/i);
  return opening ? (opening[1] ?? '') : null;
}

/**
 * True when a block's markup is one `<div>` and nothing else.
 *
 * This is the single definition of the save's "wrapped vs plain root" split:
 * the save replaces this wrapper, the preview paints this element, and the
 * reader reads this wrapper. A plain `<h2>` is the other shape, and the save
 * creates a new wrapper around it.
 */
export function isWrappedBlockHtml(html: string): boolean {
  const trimmed = html.trim();
  return trimmed.startsWith('<div') && trimmed.endsWith('</div>');
}

/**
 * The `cw-*` classes the serializer writes for a block's own root.
 *
 * This is the type's structure, not something read back out of markup: the
 * parser decides the type and the serializer re-emits its marker, so the two
 * directions cannot disagree. The preview calls the same function, which is
 * what makes its painted class list the saved one rather than a guess.
 */
export function structuralClassesForBlock(block: Block): string {
  if (block.type === 'row') {
    /* The count is structural, derived from the model, never read back from
     * the class list. A row whose markup says `cw-row--3` but that holds two
     * columns saves as two, because the columns are the document. */
    return `${ROW_CLASS} ${ROW_CLASS}--${Math.max(1, block.columns.length)}`;
  }
  return blockDefinitionView(block.type).structuralClasses(block);
}

/**
 * The structural classes on a legacy block's `<div>` wrapper, in source order.
 *
 * Only the reader's back-compat path uses this now: new saves put the design
 * on the block's root, not on a wrapper. It stays because a page saved by the
 * previous composer still has that shape, and reading it is how the editor
 * upgrades it on the next save instead of losing its design.
 */
export function structuralClassesOf(block: Block): string {
  if (!('html' in block) || typeof block.html !== 'string') return '';
  const attrs = blockWrapperAttributes(block.html);
  if (attrs === null) return '';
  const classMatch = attrs.match(/class=["']([^"']+)["']/i);
  if (!classMatch?.[1]) return '';
  return classMatch[1].split(/\s+/).filter(isStructuralBlockClass).join(' ');
}

/** A class list with the structural tokens removed, ready for the design field. */
export function designClassesOf(className: string): string {
  return className
    .split(/\s+/)
    .filter((token) => token && !isStructuralBlockClass(token))
    .join(' ');
}
