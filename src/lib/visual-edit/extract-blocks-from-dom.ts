/**
 * Extract structured blocks from a live rendered DOM element.
 *
 * Pure DOM → data: no React, no hooks, no state. Lives in `src/lib/` with the
 * other block-model utilities because it is the bridge between a rendered page
 * and the `Block[]` model the editor persists to Supabase.
 *
 * The order of checks matters: table before lists (a table can contain `<ul>`),
 * and the paragraph fallback is last so every child produces a block. A row is
 * checked before all of them: its columns contain headings, lists and images,
 * and the generic search would return the first one it found and drop the rest
 * of the layout. Rows are delegated to the block parser, so the fallback keeps
 * the same one-level structure the composer will save.
 */

import { type Block, type HeadingLevel, nextBlockId, parseHtml, ROW_CLASS } from '@/lib/blocks';
import { tableBodyRows, tableHeadRows } from '@/lib/blocks/table-dom';

export function extractBlocksFromDOM(root: HTMLElement): Block[] {
  const extracted: Block[] = [];
  const children = Array.from(root.children);

  children.forEach((child, idx) => {
    if (!(child instanceof HTMLElement)) return;

    /*
     * A row is a layout, not a container of copy. Checking a heading inside it
     * first turned a two-column row into its first column's heading; the next
     * save then wrote that flat body over the layout. The parser knows how to
     * read the row, its columns and their children, so use it rather than
     * reimplementing that shape here.
     */
    if (child.classList.contains(ROW_CLASS)) {
      extracted.push(...parseHtml(child.outerHTML));
      return;
    }

    const blockId = nextBlockId();

    // Check heading
    const heading = child.matches('h1, h2, h3, h4, h5, h6')
      ? child
      : child.querySelector('h1, h2, h3, h4, h5, h6');
    if (heading) {
      const levelNum = Number.parseInt(heading.tagName.replace('H', ''), 10) || 2;
      const level = (levelNum >= 2 && levelNum <= 4 ? levelNum : 2) as HeadingLevel;
      extracted.push({
        id: blockId,
        type: 'heading',
        level,
        html: heading.innerHTML.trim() || heading.textContent?.trim() || `Section ${idx + 1}`,
      });
      return;
    }

    // Check image
    const img = child.matches('img') ? (child as HTMLImageElement) : child.querySelector('img');
    if (img?.src) {
      extracted.push({
        id: blockId,
        type: 'image',
        src: img.src,
        alt: img.alt || '',
        caption: '',
        width: img.naturalWidth || null,
        height: img.naturalHeight || null,
      });
      return;
    }

    // Check table (checked before lists — a table can contain <ul>/<li>)
    const table = child.matches('table')
      ? (child as HTMLTableElement)
      : child.querySelector('table');
    if (table) {
      // Read this table's own sections and rows. Descendant selectors also
      // return a nested table's rows, so the outer table would gain rows that
      // belong to the cell content. The shared helper keeps that boundary the
      // same as the block parser's.
      const head = tableHeadRows(table).flatMap((row) =>
        Array.from(row.cells)
          .filter((cell) => cell.tagName.toLowerCase() === 'th')
          .map((cell) => cell.textContent?.trim() || '')
      );
      const rows = tableBodyRows(table).map((row) =>
        Array.from(row.cells).map((cell) => cell.textContent?.trim() || '')
      );
      extracted.push({
        id: blockId,
        type: 'table',
        head: head.length > 0 ? head : rows[0]?.length ? (rows.shift() ?? []) : ['Column'],
        rows: rows.length > 0 ? rows : [['Cell']],
      });
      return;
    }

    // Check lists
    const ul = child.matches('ul, ol') ? child : child.querySelector('ul, ol');
    if (ul) {
      const isOrdered = ul.tagName === 'OL';
      const items = Array.from(ul.querySelectorAll('li')).map((li) => li.textContent?.trim() || '');
      extracted.push({
        id: blockId,
        type: isOrdered ? 'orderedList' : 'bulletList',
        items: items.length > 0 ? items : ['List item'],
      });
      return;
    }

    // Check quotes
    const quote = child.matches('blockquote') ? child : child.querySelector('blockquote');
    if (quote) {
      extracted.push({
        id: blockId,
        type: 'quote',
        html: quote.innerHTML.trim() || quote.textContent?.trim() || '',
      });
      return;
    }

    // Check button / CTA
    const btn = child.matches('a, button') ? child : child.querySelector('a, button');
    if (
      btn &&
      btn instanceof HTMLElement &&
      (btn.classList.contains('btn') ||
        btn.getAttribute('role') === 'button' ||
        btn.tagName === 'BUTTON')
    ) {
      const href = btn.getAttribute('href') || '/';
      extracted.push({
        id: blockId,
        type: 'button',
        label: btn.textContent?.trim() || 'Take Action',
        href,
      });
      return;
    }

    // Paragraph or generic text
    const p = child.matches('p') ? child : child.querySelector('p');
    const htmlContent = p ? p.innerHTML.trim() : child.innerHTML.trim();
    if (htmlContent) {
      extracted.push({
        id: blockId,
        type: 'paragraph',
        html: htmlContent,
      });
    } else {
      extracted.push({
        id: blockId,
        type: 'paragraph',
        html: child.textContent?.trim() || `Section ${idx + 1} content`,
      });
    }
  });

  return extracted.length > 0
    ? extracted
    : [{ id: nextBlockId(), type: 'paragraph', html: 'Section content' }];
}
