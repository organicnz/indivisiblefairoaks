import { isStructuralBlockClass } from './structural-classes';
import { tableColumnCount } from './table-ops';
import { themeAttributesFor, themeModeFromClassList } from './theme';
import type { Block } from './types';

/** Escape for HTML text content. `&`, `<`, `>` only. */
export function escapeHtmlText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Escape for a double-quoted attribute value. */
export function escapeHtmlAttr(value: string): string {
  return escapeHtmlText(value).replace(/"/g, '&quot;');
}

/**
 * The presentation a block's own root carries.
 *
 * This is the single writer for design, identity and theme. `rootAttributes`
 * turns it into the save's markup, and the composer's live preview paints the
 * same value onto the page — so "preview equals save" is a property of one
 * function rather than a convention two code paths have to remember.
 */
export interface BlockRootPresentation {
  /** The complete class list, design utilities then structural classes. */
  className: string;
  /** The anchor id, or null when the block has none. */
  anchorId: string | null;
  /** The theme attribute, or null when the block inherits the page's. */
  theme: { name: 'data-theme' | 'data-theme-mode'; value: 'dark' | 'light' | 'system' } | null;
  /** Inline CSS from the Code tab, or null. */
  style: string | null;
}

export function blockRootPresentation(block: Block, structural = ''): BlockRootPresentation {
  const shell = block.shell;
  // A shell can arrive from pasted JSON as well as from the parser. Structural
  // classes are the type's, never the design's: letting one through would let a
  // pasted paragraph's shell turn it into a callout on the next parse.
  const design = (shell?.className ?? '')
    .split(/\s+/)
    .filter((token) => token && !isStructuralBlockClass(token))
    .join(' ');
  return {
    className: [design, structural].filter(Boolean).join(' ').trim(),
    anchorId: shell?.anchorId ?? null,
    theme: themeAttributesFor(themeModeFromClassList(design) ?? 'inherit'),
    style: shell?.style ?? null,
  };
}

/** The attributes the block's own root carries, escaped for markup. */
export function rootAttributes(block: Block, structural = ''): string {
  const root = blockRootPresentation(block, structural);
  const idAttr = root.anchorId ? ` id="${escapeHtmlAttr(root.anchorId)}"` : '';
  const classAttr = root.className ? ` class="${escapeHtmlAttr(root.className)}"` : '';
  const themeAttr = root.theme ? ` ${root.theme.name}="${root.theme.value}"` : '';
  const styleAttr = root.style ? ` style="${escapeHtmlAttr(root.style)}"` : '';
  return `${idAttr}${classAttr}${themeAttr}${styleAttr}`;
}

/**
 * Wrap inline HTML in a paragraph unless it already contains block-level
 * markup. Used by the containers whose inner content is authored as inline HTML
 * but which read better (and survive sanitization more predictably) with a real
 * paragraph inside.
 */
export function maybeWrapInline(html: string): string {
  if (/<(?:p|div|ul|ol|blockquote|pre|table|figure|h[1-6])\b/i.test(html)) return html;
  return `<p>${html}</p>`;
}

export function serializeList(items: string[], ordered: boolean, attrs: string): string {
  const tag = ordered ? 'ol' : 'ul';
  const body = items.map((item) => `<li>${item}</li>`).join('');
  return `<${tag}${attrs}>${body}</${tag}>`;
}

export function serializeTable(head: string[], rows: string[][], attrs: string): string {
  // Column count is driven by the widest row, not by the header. Sizing rows
  // from `head.length` silently dropped every cell past the header width, which
  // is unrecoverable — the editor would quietly shorten the author's table on
  // the first save. `table-ops` owns the rule; this function and both table
  // editors read it from there.
  const columns = tableColumnCount({ head, rows });
  const headRow = Array.from({ length: columns }, (_, i) => `<th>${head[i] ?? ''}</th>`).join('');
  const bodyRows = rows
    .map(
      (row) =>
        `<tr>${Array.from({ length: columns }, (_, i) => `<td>${row[i] ?? ''}</td>`).join('')}</tr>`
    )
    .join('');
  const thead = columns > 0 ? `<thead><tr>${headRow}</tr></thead>` : '';
  const tbody = bodyRows ? `<tbody>${bodyRows}</tbody>` : '';
  // Empty cells are emitted empty rather than padded with `&nbsp;`: sanitize-html
  // decodes entities and re-encodes them, so a literal `&nbsp;` does not survive
  // the round trip byte-for-byte. The CSS gives cells a minimum width instead.
  return `<table${attrs}>${thead}${tbody}</table>`;
}
