import { isTrustedLinkHref } from '@/lib/trusted-links';
import { blockDefinitionView, leafBlockContentText } from './definitions';
import {
  BLOCK_TAGS,
  hasVisibleHtml,
  inlineHtmlFromElement,
  inlineHtmlFromNode,
  inlineHtmlFromStored,
  isDroppedInlineTag,
  isElement,
  tagOf,
} from './inline-html';
import { escapeHtmlAttr, escapeHtmlText } from './render-utils';
import { type Block, type HeadingLevel, nextBlockId } from './types';

export { inlineHtmlFromElement, inlineHtmlFromStored };

/**
 * The clipboard pipeline shared by every rich-text authoring surface.
 *
 * A contentEditable's default paste is a direct DOM insertion: markup from
 * Google Docs, Word or a web page arrives with its own block elements, classes,
 * inline CSS and event attributes and is pasted *inside* the current block. A
 * paragraph then holds `<div>`, `<h1>` or `<table>`, which is invalid HTML the
 * browser re-shapes on its next read; a heading can end up holding a list. The
 * published sanitizer removes the dangerous parts, but the editor has already
 * shown the author a structure it cannot save.
 *
 * This module is the one conversion from clipboard HTML to the block model.
 * Every rich-text surface uses it:
 *
 *   - the inline block editor in `BlockEditor` splits a multi-block paste into
 *     real blocks and flattens a paste into a heading, quote or list item into
 *     safe inline HTML;
 *   - the visual composer's rich-text editor inserts the same inline HTML;
 *   - the in-page overlay's inline edit inserts it into the live element it
 *     is editing, because that session commits one block root and cannot hold
 *     nested block markup.
 *
 * The same inline vocabulary is the table cell editor's boundary. A cell is one
 * inline run, so `inlineHtmlFromElement` and `inlineHtmlFromStored` normalize
 * what the cell editor reads and writes with exactly this allowlist, rather
 * than teaching a second surface what a cell may contain.
 *
 * The rules are deliberately narrow. Text and the inline marks the editor can
 * serialize survive; links keep only a trusted destination (the same predicate
 * the publish sanitizer uses); images become image blocks when the source can
 * render; and everything else is unwrapped rather than copied. No `class`,
 * `style`, `id` or `data-*` attribute crosses the boundary, so a pasted page
 * cannot restyle the editor or the site.
 *
 * Plain text is read as Markdown when it carries Markdown structure. Editors
 * write issue bodies, posts and pages in Markdown and paste them in; before
 * this, a pasted `## Heading` became a paragraph with two hashes in it. The
 * subset is the one the block model can store: ATX headings, bullet and
 * ordered lists, quotes, fenced code, dividers, and the inline marks, links
 * and code spans. Anything else stays literal text.
 */

/** A paste larger than this is merged into one trailing paragraph. */
export const MAX_PASTED_BLOCKS = 100;

/** A pasted table keeps its first 100 rows; the rest would freeze the editor. */
const MAX_PASTED_TABLE_ROWS = 100;

/** A pasted table keeps its first 20 columns; a wider grid is not readable. */
const MAX_PASTED_TABLE_COLUMNS = 20;

/** True when a wrapper holds block-level children rather than inline copy. */
function containsBlockChild(element: Element): boolean {
  return [...element.children].some((child) => BLOCK_TAGS.has(tagOf(child)));
}

/** A source the image block can render and the sanitizer keeps. */
function isPasteableImageSrc(value: string): boolean {
  const src = value.trim();
  if (!src) return false;
  if (src.startsWith('/') && !src.startsWith('//')) return true;
  return /^https?:\/\//i.test(src);
}

function pushImageBlock(image: Element, caption: string, blocks: Block[]): void {
  const src = (image.getAttribute('src') ?? '').trim();
  if (!isPasteableImageSrc(src)) return;

  const width = Number(image.getAttribute('width'));
  const height = Number(image.getAttribute('height'));
  blocks.push({
    id: nextBlockId(),
    type: 'image',
    src,
    alt: (image.getAttribute('alt') ?? '').trim(),
    caption: caption.trim(),
    width: Number.isFinite(width) && width > 0 ? Math.trunc(width) : null,
    height: Number.isFinite(height) && height > 0 ? Math.trunc(height) : null,
  });
}

function pushTableBlock(table: HTMLTableElement, blocks: Block[]): void {
  const rows = [...table.rows]
    .slice(0, MAX_PASTED_TABLE_ROWS)
    .map((row) =>
      [...row.cells].slice(0, MAX_PASTED_TABLE_COLUMNS).map((cell) => inlineHtmlFromElement(cell))
    );

  if (rows.length === 0) return;
  if (!rows.some((row) => row.some(hasVisibleHtml))) return;

  // The first row is the header, whether it used `<th>` or not. The parser does
  // the same for a table without headings, so a round trip is stable.
  const [head = [], ...body] = rows;
  blocks.push({ id: nextBlockId(), type: 'table', head, rows: body });
}

function pushHeadingBlock(element: Element, blocks: Block[]): void {
  const html = inlineHtmlFromElement(element);
  if (!hasVisibleHtml(html)) return;
  const source = Number(tagOf(element).slice(1));
  const level = Math.min(4, Math.max(2, source)) as HeadingLevel;
  blocks.push({ id: nextBlockId(), type: 'heading', level, html });
}

function pushListBlock(element: Element, blocks: Block[]): void {
  const items = [...element.children]
    .filter((child) => tagOf(child) === 'li')
    .map((item) => inlineHtmlFromElement(item))
    .filter(hasVisibleHtml);

  if (items.length === 0) return;
  const type = tagOf(element) === 'ol' ? 'orderedList' : 'bulletList';
  blocks.push({ id: nextBlockId(), type, items });
}

/**
 * A paragraph-like container as text runs and image blocks.
 *
 * An `<img>` is not inline text: storing one inside a paragraph's `html` puts a
 * block element in an inline run, and the next parse cannot recover it. Word
 * processors and web pages usually deliver an image inside a paragraph, a span
 * or a link, so the walk splits the container around each image: the words
 * before and after stay paragraphs, and the image becomes an image block.
 */
function pushParagraphLike(element: Element, blocks: Block[]): void {
  let run = '';

  const flush = () => {
    if (hasVisibleHtml(run)) blocks.push({ id: nextBlockId(), type: 'paragraph', html: run });
    run = '';
  };

  for (const child of element.childNodes) {
    const images =
      isElement(child) && tagOf(child) === 'img'
        ? [child]
        : isElement(child)
          ? [...child.querySelectorAll('img')]
          : [];

    if (images.length === 0) {
      run += inlineHtmlFromNode(child);
      continue;
    }

    flush();
    for (const image of images) pushImageBlock(image, '', blocks);

    // Keep the words around a wrapped image; the image is a block now.
    if (isElement(child) && tagOf(child) !== 'img') {
      const withoutImages = child.cloneNode(true) as Element;
      for (const image of withoutImages.querySelectorAll('img')) image.remove();
      const remainder = inlineHtmlFromNode(withoutImages);
      if (hasVisibleHtml(remainder)) run += remainder;
    }
  }
  flush();
}

/** The block-level meaning of one element, or nothing when it holds no copy. */
function pushBlock(element: Element, blocks: Block[]): void {
  const tag = tagOf(element);
  if (isDroppedInlineTag(tag)) return;

  if (tag === 'p' || tag === 'li') {
    pushParagraphLike(element, blocks);
    return;
  }

  if (
    tag === 'h1' ||
    tag === 'h2' ||
    tag === 'h3' ||
    tag === 'h4' ||
    tag === 'h5' ||
    tag === 'h6'
  ) {
    pushHeadingBlock(element, blocks);
    return;
  }

  if (tag === 'ul' || tag === 'ol') {
    pushListBlock(element, blocks);
    return;
  }

  if (tag === 'blockquote') {
    const html = inlineHtmlFromElement(element);
    if (hasVisibleHtml(html)) blocks.push({ id: nextBlockId(), type: 'quote', html });
    return;
  }

  if (tag === 'pre') {
    const code = element.querySelector('code') ?? element;
    const text = (code.textContent ?? '').replace(/\n$/, '');
    if (text.trim()) blocks.push({ id: nextBlockId(), type: 'code', text });
    return;
  }

  if (tag === 'hr') {
    blocks.push({ id: nextBlockId(), type: 'divider' });
    return;
  }

  if (tag === 'table') {
    pushTableBlock(element as HTMLTableElement, blocks);
    return;
  }

  if (tag === 'img') {
    pushImageBlock(element, '', blocks);
    return;
  }

  if (tag === 'figure') {
    const image = element.querySelector('img');
    if (image) {
      const caption = element.querySelector('figcaption')?.textContent ?? '';
      pushImageBlock(image, caption, blocks);
      return;
    }
    const html = inlineHtmlFromElement(element);
    if (hasVisibleHtml(html)) blocks.push({ id: nextBlockId(), type: 'paragraph', html });
    return;
  }

  if (
    tag === 'div' ||
    tag === 'section' ||
    tag === 'article' ||
    tag === 'main' ||
    tag === 'header' ||
    tag === 'footer'
  ) {
    // A wrapper around blocks is grouping, not copy: recurse so each child keeps
    // its own block type. A wrapper around inline content is one paragraph,
    // which is what Google Docs and Word produce around a line of text.
    if (containsBlockChild(element)) {
      pushChildren(element, blocks);
      return;
    }
    pushParagraphLike(element, blocks);
    return;
  }

  pushParagraphLike(element, blocks);
}

/**
 * Walk a container's children, grouping inline runs into paragraphs and
 * handing every block element to `pushBlock`.
 */
function pushChildren(root: ParentNode, blocks: Block[]): void {
  let inlineRun: Node[] = [];

  const flush = () => {
    if (inlineRun.length === 0) return;
    const html = inlineRun.map((node) => inlineHtmlFromNode(node)).join('');
    inlineRun = [];
    if (hasVisibleHtml(html)) blocks.push({ id: nextBlockId(), type: 'paragraph', html });
  };

  for (const node of root.childNodes) {
    if (isElement(node) && BLOCK_TAGS.has(tagOf(node))) {
      flush();
      pushBlock(node, blocks);
      continue;
    }
    /*
     * A wrapper around block children is grouping, not text. Google Docs wraps
     * an entire paste in `<b style="font-weight:normal" id="docs-internal-…">`
     * around its paragraphs; treating that as an inline run merged every line
     * into one bold paragraph and lost the structure.
     */
    if (isElement(node) && containsBlockChild(node)) {
      flush();
      pushChildren(node, blocks);
      continue;
    }
    if (node.nodeType === Node.TEXT_NODE || isElement(node)) inlineRun.push(node);
  }
  flush();
}

function blocksFromHtml(html: string): Block[] {
  const document = new DOMParser().parseFromString(html, 'text/html');
  const blocks: Block[] = [];
  pushChildren(document.body, blocks);
  return blocks;
}

/** Plain text pasted with no HTML: blank lines split blocks, single lines break. */
function plainTextHtml(text: string): string {
  return text.replace(/\r\n?/g, '\n').split('\n').map(escapeHtmlText).join('<br>');
}

/**
 * One inline Markdown token: code span, strong, emphasis, strikethrough or
 * link. Alternation order matters — `**bold**` must win over `*em*`.
 */
const MARKDOWN_INLINE =
  /(`+)([^`]+?)\1|\*\*([\s\S]+?)\*\*|~~([\s\S]+?)~~|\*([^*\n]+?)\*|\[([^\]\n]+)\]\(([^)\s]+)\)/;

const MARKDOWN_HEADING = /^\s{0,3}(#{1,6})\s+(.*)$/;
const MARKDOWN_FENCE = /^\s{0,3}(```|~~~)\s*[\w+-]*\s*$/;
const MARKDOWN_DIVIDER = /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/;
const MARKDOWN_QUOTE = /^\s{0,3}>\s?(.*)$/;
const MARKDOWN_BULLET = /^\s{0,3}[-*+]\s+(.*)$/;
const MARKDOWN_ORDERED = /^\s{0,3}\d+[.)]\s+(.*)$/;

/** The markers that start a block, used for detection and paragraph breaks. */
const MARKDOWN_START = [
  MARKDOWN_HEADING,
  MARKDOWN_FENCE,
  MARKDOWN_DIVIDER,
  MARKDOWN_QUOTE,
  MARKDOWN_BULLET,
  MARKDOWN_ORDERED,
];

/** Inline marks that make a plain paragraph worth reading as Markdown. */
const MARKDOWN_INLINE_HINT = /\*\*[^\s*][\s\S]*?\*\*|`[^`\n]+`|\[[^\]\n]+\]\([^)\s]+\)/;

function startsMarkdownBlock(line: string): boolean {
  return MARKDOWN_START.some((pattern) => pattern.test(line));
}

/**
 * Whether plain text is Markdown rather than prose.
 *
 * Detection is deliberately conservative: a line has to start with a block
 * marker, or the text has to carry an inline mark that prose does not write
 * (`**x**`, `` `x` ``, `[x](url)`). A paragraph that merely contains `*` or `#`
 * stays a paragraph.
 */
export function looksLikeMarkdown(text: string): boolean {
  const normalized = text.replace(/\r\n?/g, '\n');
  if (!normalized.trim()) return false;
  return MARKDOWN_INLINE_HINT.test(normalized)
    ? true
    : normalized.split('\n').some(startsMarkdownBlock);
}

/**
 * Inline Markdown to the editor's inline HTML vocabulary.
 *
 * Only tags the block model can store are written, and a link keeps only a
 * trusted destination — the same predicate the publish sanitizer applies. An
 * untrusted link keeps its words and loses its destination, exactly as the
 * clipboard pipeline already does. `links: false` is for a paste inside an
 * existing anchor, where a second anchor would be invalid.
 */
function markdownInlineHtml(
  source: string,
  { links = true, depth = 0 }: { links?: boolean; depth?: number } = {}
): string {
  if (depth > 4) return escapeHtmlText(source);

  let out = '';
  let rest = source;
  while (rest) {
    const match = MARKDOWN_INLINE.exec(rest);
    if (!match) {
      out += escapeHtmlText(rest);
      break;
    }

    out += escapeHtmlText(rest.slice(0, match.index));
    const [token, , code, strong, strike, emphasis, linkText, href] = match;
    if (code !== undefined) {
      out += `<code>${escapeHtmlText(code)}</code>`;
    } else if (strong !== undefined) {
      out += `<strong>${markdownInlineHtml(strong, { links, depth: depth + 1 })}</strong>`;
    } else if (strike !== undefined) {
      out += `<s>${markdownInlineHtml(strike, { links, depth: depth + 1 })}</s>`;
    } else if (emphasis !== undefined) {
      out += `<em>${markdownInlineHtml(emphasis, { links, depth: depth + 1 })}</em>`;
    } else if (linkText !== undefined && href !== undefined) {
      const inner = markdownInlineHtml(linkText, { links, depth: depth + 1 });
      out +=
        links && isTrustedLinkHref(href)
          ? `<a href="${escapeHtmlAttr(href.trim())}">${inner}</a>`
          : inner;
    }
    rest = rest.slice(match.index + token.length);
  }
  return out;
}

/**
 * Read plain text as Markdown blocks.
 *
 * Headings are clamped to the editor's 2–4 range, as the HTML paste path does.
 * A fenced block keeps its lines literally; every other run is parsed for
 * inline marks. Blank lines end a paragraph, and a block marker ends one too.
 */
function blocksFromMarkdown(text: string, { links = true }: { links?: boolean } = {}): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: Block[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? '';
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const fence = MARKDOWN_FENCE.exec(line);
    if (fence) {
      const marker = fence[1] ?? '```';
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? '').trim().startsWith(marker)) {
        code.push(lines[index] ?? '');
        index += 1;
      }
      if (index < lines.length) index += 1;
      const content = code.join('\n');
      if (content.trim()) blocks.push({ id: nextBlockId(), type: 'code', text: content });
      continue;
    }

    if (MARKDOWN_DIVIDER.test(line)) {
      blocks.push({ id: nextBlockId(), type: 'divider' });
      index += 1;
      continue;
    }

    const heading = MARKDOWN_HEADING.exec(line);
    if (heading) {
      const level = Math.min(4, Math.max(2, (heading[1] ?? '').length)) as HeadingLevel;
      const html = markdownInlineHtml(heading[2] ?? '', { links });
      if (hasVisibleHtml(html)) blocks.push({ id: nextBlockId(), type: 'heading', level, html });
      index += 1;
      continue;
    }

    if (MARKDOWN_QUOTE.test(line)) {
      const parts: string[] = [];
      while (index < lines.length) {
        const quoted = MARKDOWN_QUOTE.exec(lines[index] ?? '');
        if (!quoted) break;
        parts.push(quoted[1] ?? '');
        index += 1;
      }
      const html = parts.map((part) => markdownInlineHtml(part, { links })).join('<br>');
      if (hasVisibleHtml(html)) blocks.push({ id: nextBlockId(), type: 'quote', html });
      continue;
    }

    const listType = MARKDOWN_BULLET.test(line) ? 'bulletList' : 'orderedList';
    const listPattern = listType === 'bulletList' ? MARKDOWN_BULLET : MARKDOWN_ORDERED;
    if (listPattern.test(line)) {
      const items: string[] = [];
      while (index < lines.length) {
        const item = listPattern.exec(lines[index] ?? '');
        if (!item) break;
        const html = markdownInlineHtml(item[1] ?? '', { links });
        if (hasVisibleHtml(html)) items.push(html);
        index += 1;
      }
      if (items.length > 0) blocks.push({ id: nextBlockId(), type: listType, items } as Block);
      continue;
    }

    const parts: string[] = [];
    while (index < lines.length) {
      const current = lines[index] ?? '';
      if (!current.trim()) break;
      if (parts.length > 0 && startsMarkdownBlock(current)) break;
      parts.push(current);
      index += 1;
    }
    const html = parts.map((part) => markdownInlineHtml(part, { links })).join('<br>');
    if (hasVisibleHtml(html)) blocks.push({ id: nextBlockId(), type: 'paragraph', html });
  }

  return blocks;
}

function blocksFromPlainText(text: string): Block[] {
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];

  return normalized
    .split(/\n{2,}/)
    .map((chunk) => ({
      id: nextBlockId(),
      type: 'paragraph' as const,
      html: chunk.split('\n').map(escapeHtmlText).join('<br>'),
    }))
    .filter((block) => hasVisibleHtml(block.html));
}

/**
 * The inline form of a block, used only when a paste is collapsed into one.
 *
 * The per-type text comes from the block's own definition, so a new block type
 * is not silently dropped from the cap's tail. Only the list keeps its own
 * branch: its items are already inline HTML and must not be escaped.
 */
function blockInlineHtml(block: Block): string {
  if (block.type === 'row') return '';
  if (block.type === 'bulletList' || block.type === 'orderedList') {
    return block.items.join('<br>');
  }
  const content = leafBlockContentText(block);
  return blockDefinitionView(block.type).textual
    ? content
    : escapeHtmlText(content).replace(/\n/g, '<br>');
}

/**
 * Keep a huge paste finite without losing its words.
 *
 * A 10,000-paragraph paste would create 10,000 blocks and a re-render the
 * browser cannot complete. The tail is merged into one final paragraph, so the
 * text is still there and the author can split it deliberately.
 */
function capPastedBlocks(blocks: Block[]): Block[] {
  if (blocks.length <= MAX_PASTED_BLOCKS) return blocks;

  const head = blocks.slice(0, MAX_PASTED_BLOCKS - 1);
  const tail = blocks
    .slice(MAX_PASTED_BLOCKS - 1)
    .map(blockInlineHtml)
    .filter(hasVisibleHtml)
    .join('<br><br>');
  return tail ? [...head, { id: nextBlockId(), type: 'paragraph', html: tail }] : head;
}

/**
 * Convert clipboard HTML (or its plain-text fallback) into blocks.
 *
 * Returns an empty array when the clipboard carries no visible content.
 */
export function pasteBlocksFromClipboard(html: string, text: string): Block[] {
  const fromHtml = html.trim() ? blocksFromHtml(html) : [];
  const blocks =
    fromHtml.length > 0
      ? fromHtml
      : looksLikeMarkdown(text)
        ? blocksFromMarkdown(text)
        : blocksFromPlainText(text);
  return capPastedBlocks(blocks);
}

/**
 * Convert a paste into one inline run, for the surfaces that cannot split into
 * blocks: a heading, a quote, a callout, a list item and the visual composer.
 *
 * Formatting survives; block boundaries become `<br><br>`. The plain-text
 * fallback keeps every character, escaped. `links: false` is for a paste
 * inside an existing anchor, where a link could not be represented without
 * nested anchors.
 */
export function inlineHtmlFromClipboard(
  html: string,
  text: string,
  { links = true }: { links?: boolean } = {}
): string {
  if (html.trim()) {
    const document = new DOMParser().parseFromString(html, 'text/html');
    const inline = inlineHtmlFromElement(document.body, { links });
    if (hasVisibleHtml(inline)) return inline;
  }
  if (looksLikeMarkdown(text)) {
    // Block markers are structure, not copy: a heading's `##` and a list's `-`
    // do not survive into one inline run. The blocks keep their words, marks
    // and trusted links, and the run separates them the way a pasted block
    // paste already does.
    const markdown = blocksFromMarkdown(text, { links })
      .map(blockInlineHtml)
      .filter(hasVisibleHtml)
      .join('<br><br>');
    if (hasVisibleHtml(markdown)) return markdown;
  }
  const plain = plainTextHtml(text);
  return hasVisibleHtml(plain) ? plain : '';
}
