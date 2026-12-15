/**
 * The inline HTML vocabulary shared by paste, table cells and previews.
 *
 * A single inline run — a table cell, a heading, a quote — is not block HTML.
 * The editor normalizes it with this allowlist, and every renderer must read it
 * the same way or a stored `<strong>` becomes literal text.
 *
 * This lives apart from `paste.ts` so a renderer can sanitize one cell without
 * pulling the clipboard pipeline and the block model into its bundle, and
 * without reaching for the full `sanitize-html` parser. The rules are the same
 * ones a paste uses: text and the marks the serializer can write survive, a
 * link keeps only a trusted destination, and every other tag is unwrapped.
 */
import { isTrustedLinkHref } from '@/lib/trusted-links';
import { escapeHtmlAttr, escapeHtmlText } from './render-utils';
import { stripTags } from './text';

/** Elements whose contents are never copy: scripts, styles and page furniture. */
const DROP_SUBTREE = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'iframe',
  'svg',
  'math',
  'canvas',
  'video',
  'audio',
  'object',
  'embed',
  'form',
  'select',
  'textarea',
  'button',
  'input',
  'meta',
  'link',
  'base',
  'head',
  'title',
  'colgroup',
  'col',
]);

/** Inline tags the block model keeps, and the tags they are normalized to. */
const INLINE_MAP: Record<string, string> = {
  b: 'strong',
  i: 'em',
  strike: 's',
  del: 's',
};

const INLINE_TAGS = new Set(['strong', 'em', 'u', 's', 'code', 'mark', 'sub', 'sup']);

/** True for a tag the inline allowlist keeps and the block model can write. */
export function isInlineTag(tag: string): boolean {
  return INLINE_TAGS.has(tag);
}

/** Elements that start a new block when they appear at a block boundary. */
export const BLOCK_TAGS = new Set([
  'p',
  'div',
  'section',
  'article',
  'main',
  'header',
  'footer',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'pre',
  'hr',
  'table',
  'figure',
  'img',
]);

/**
 * The same boundaries for an inline run, plus table structure.
 *
 * A table is one block, but when a paste lands in a heading or the overlay a
 * table has no block to become. Its rows and cells are boundaries here so the
 * cells stay apart; without them every cell is glued into one word.
 */
const INLINE_BOUNDARIES = new Set([
  ...BLOCK_TAGS,
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'caption',
]);

export function tagOf(element: Element): string {
  return element.tagName.toLowerCase();
}

export function isElement(node: Node): node is Element {
  return node.nodeType === Node.ELEMENT_NODE;
}

/** True when the HTML has text a reader can see. `<br>` and `&nbsp;` do not count. */
export function hasVisibleHtml(html: string): boolean {
  return (
    stripTags(html)
      .replace(/\u00a0/g, ' ')
      .trim().length > 0
  );
}

/** The site's link rule, applied at paste instead of at publish. */
function trustedHref(value: string | null): string | null {
  if (!value) return null;
  const href = value.trim();
  return href && isTrustedLinkHref(href) ? href : null;
}

/** True for a tag whose contents never count as copy. */
export function isDroppedInlineTag(tag: string): boolean {
  return DROP_SUBTREE.has(tag);
}

/**
 * One node's inline HTML, without flattening block children.
 *
 * The block splitter already decided the boundary; this is the per-node form
 * it uses while walking a container.
 */
export function inlineHtmlFromNode(node: Node, { links = true } = {}): string {
  return inlineHtml(node, links);
}

/**
 * One node as the inline HTML a block stores.
 *
 * Block elements are unwrapped, because the caller has already decided where
 * the block boundary is. A link without a trusted destination keeps its words.
 * `links` is false when the paste lands inside an existing anchor: a nested
 * `<a>` is invalid HTML, so the words survive and the destination does not.
 */
function inlineHtml(node: Node, links = true): string {
  if (node.nodeType === Node.TEXT_NODE) return escapeHtmlText(node.textContent ?? '');
  if (!isElement(node)) return '';

  const element = node;
  const tag = tagOf(element);
  if (DROP_SUBTREE.has(tag)) return '';
  if (tag === 'br') return '<br>';
  if (tag === 'img') return escapeHtmlText(element.getAttribute('alt') ?? '');

  const inner = [...element.childNodes].map((child) => inlineHtml(child, links)).join('');
  if (!inner) return '';

  if (tag === 'a') {
    const href = links ? trustedHref(element.getAttribute('href')) : null;
    return href ? `<a href="${escapeHtmlAttr(href)}">${inner}</a>` : inner;
  }

  const mapped = INLINE_MAP[tag] ?? tag;
  return INLINE_TAGS.has(mapped) ? `<${mapped}>${inner}</${mapped}>` : inner;
}

/**
 * A container's content as one inline run, with blank lines between its block
 * children. Used by the block types that hold a single run: quote, callout,
 * heading, a table cell, and the overlay's inline edit.
 *
 * A block child is flattened recursively rather than unwrapped in one step, so
 * a list or wrapper inside it keeps a separator between its own items. The one
 * exception is an image, whose only inline form is its alt text.
 */
function flattenInline(element: ParentNode, links = true): string {
  const parts: string[] = [];
  let run = '';

  const flush = () => {
    if (hasVisibleHtml(run)) parts.push(run);
    run = '';
  };

  for (const child of element.childNodes) {
    if (isElement(child) && INLINE_BOUNDARIES.has(tagOf(child))) {
      flush();
      const inner = tagOf(child) === 'img' ? inlineHtml(child, links) : flattenInline(child, links);
      if (hasVisibleHtml(inner)) parts.push(inner);
      continue;
    }
    run += inlineHtml(child, links);
  }
  flush();

  return parts.join('<br><br>');
}

/**
 * The inline HTML of an authored container, through the same allowlist a paste
 * uses. A table cell is one inline run, so its editor and the parser read it
 * with this rule rather than inventing a second tag vocabulary.
 */
export function inlineHtmlFromElement(container: ParentNode, { links = true } = {}): string {
  return flattenInline(container, links);
}

/**
 * A stored inline value as safe HTML for an editor or a preview.
 *
 * The value can come from an older row, a paste or hand-edited markup, so it is
 * parsed and re-emitted through the inline allowlist instead of being trusted
 * as HTML. A `<template>` is inert: scripts and event handlers never run while
 * the value is normalized.
 */
export function inlineHtmlFromStored(stored: string): string {
  /*
   * A shared preview can be server-rendered before it reaches the composer.
   * There is no DOM there, so fall back to escaped words instead of throwing;
   * the browser render replaces them with the allowlisted marks.
   */
  if (typeof document === 'undefined') return escapeHtmlText(stripTags(stored));
  const template = document.createElement('template');
  template.innerHTML = stored;
  return flattenInline(template.content);
}
