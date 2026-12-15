/**
 * A tiny read-only HTML tree for runtimes without `DOMParser`.
 *
 * The block editor runs in the browser, where `parseHtml` uses the real
 * `DOMParser`. Server actions (newsletter broadcast copy, shared email
 * rendering) need the same parser in Bun/Node. This module builds just enough
 * of the DOM surface the block parser reads: `nodeType`, `tagName`,
 * `classList`, attributes, children, `innerHTML`/`outerHTML`, `textContent`,
 * simple `querySelector` and table row/cell accessors.
 *
 * `innerHTML` and `outerHTML` are raw source slices. The serializer writes
 * canonical markup, so slicing preserves entities and inline formatting exactly
 * as authored. The parser is deliberately forgiving for migrated markup:
 * unclosed paragraphs and list items close on the next block-level start tag,
 * and stray text between blocks remains a text node for the shared parser to
 * wrap.
 */

import { decodeHtmlEntities } from './entities';

const NODE_ELEMENT = 1;
const NODE_TEXT = 3;

const VOID_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

const RAW_TEXT_TAGS = new Set(['script', 'style', 'textarea', 'title']);

/** Start tags that close an open paragraph, as a browser parser does. */
const BLOCK_START_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'details',
  'div',
  'dl',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'hr',
  'main',
  'menu',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'table',
  'ul',
]);

class FallbackTextNode {
  readonly nodeType = NODE_TEXT;
  readonly data: string;

  constructor(data: string) {
    this.data = data;
  }

  get textContent(): string {
    return this.data;
  }
}

interface FallbackClassList {
  contains(name: string): boolean;
  [Symbol.iterator](): Iterator<string>;
}

interface FallbackRowContainer {
  readonly rows: FallbackElement[];
}

function isElement(node: FallbackElement | FallbackTextNode): node is FallbackElement {
  return node.nodeType === NODE_ELEMENT;
}

class FallbackElement {
  readonly nodeType = NODE_ELEMENT;
  readonly tagName: string;
  readonly attributes: Record<string, string>;
  readonly childNodes: Array<FallbackElement | FallbackTextNode> = [];
  readonly source: string;
  readonly startIndex: number;
  contentStart: number;
  contentEnd: number;
  endIndex: number;

  constructor(
    tagName: string,
    source: string,
    startIndex: number,
    contentStart: number,
    attributes: Record<string, string>
  ) {
    this.tagName = tagName.toUpperCase();
    this.source = source;
    this.startIndex = startIndex;
    this.contentStart = contentStart;
    this.contentEnd = contentStart;
    this.endIndex = contentStart;
    this.attributes = attributes;
  }

  get children(): FallbackElement[] {
    return this.childNodes.filter(isElement);
  }

  get classList(): FallbackClassList {
    const tokens = (this.getAttribute('class') ?? '').split(/\s+/).filter(Boolean);
    return {
      contains: (name: string) => tokens.includes(name),
      [Symbol.iterator]: () => tokens[Symbol.iterator](),
    };
  }

  get id(): string {
    return this.getAttribute('id') ?? '';
  }

  getAttribute(name: string): string | null {
    return this.attributes[name.toLowerCase()] ?? null;
  }

  get innerHTML(): string {
    return this.source.slice(this.contentStart, this.contentEnd);
  }

  get outerHTML(): string {
    return this.source.slice(this.startIndex, this.endIndex);
  }

  get textContent(): string {
    return this.childNodes.map((node) => node.textContent).join('');
  }

  querySelector(selector: string): FallbackElement | null {
    const trimmed = selector.trim().toLowerCase();
    if (!trimmed) return null;
    const match = (element: FallbackElement): boolean => {
      if (trimmed.startsWith('.')) return element.classList.contains(trimmed.slice(1));
      if (trimmed.startsWith('#')) return element.id === trimmed.slice(1);
      return element.tagName.toLowerCase() === trimmed;
    };
    const visit = (element: FallbackElement): FallbackElement | null => {
      for (const child of element.children) {
        if (match(child)) return child;
        const found = visit(child);
        if (found) return found;
      }
      return null;
    };
    return visit(this);
  }

  /** Direct table rows, like `HTMLTableElement.rows` for this table's level. */
  get rows(): FallbackElement[] {
    return this.children.filter((child) => child.tagName.toLowerCase() === 'tr');
  }

  /** One row's cells; only table rows expose this in the block parser. */
  get cells(): FallbackElement[] {
    return this.children.filter((child) => {
      const tag = child.tagName.toLowerCase();
      return tag === 'td' || tag === 'th';
    });
  }

  get tHead(): FallbackElement | null {
    return this.children.find((child) => child.tagName.toLowerCase() === 'thead') ?? null;
  }

  /**
   * Table body sections, synthesising a section for bare `<tr>` children.
   *
   * Browsers insert an implicit `<tbody>`, so migrated tables often omit it.
   * The block parser reads `tBodies[].rows`; returning a row container for bare
   * rows keeps the same result without re-serialising the source.
   */
  get tBodies(): FallbackRowContainer[] {
    if (this.tagName.toLowerCase() !== 'table') return [];
    const bodies = this.children.filter((child) => child.tagName.toLowerCase() === 'tbody');
    const bareRows = this.rows;
    if (bareRows.length === 0) return bodies;
    return [...bodies, { rows: bareRows }];
  }
}

function parseAttributes(
  html: string,
  start: number
): { attrs: Record<string, string>; end: number; selfClosing: boolean } {
  const attrs: Record<string, string> = {};
  let pos = start;
  let selfClosing = false;

  while (pos < html.length) {
    while (pos < html.length && /\s/.test(html[pos])) pos += 1;
    if (pos >= html.length) break;

    const char = html[pos];
    if (char === '>') {
      pos += 1;
      break;
    }
    if (char === '/' && html[pos + 1] === '>') {
      selfClosing = true;
      pos += 2;
      break;
    }
    if (char === '/') {
      pos += 1;
      continue;
    }

    const nameStart = pos;
    while (pos < html.length && !/[\s=/>]/.test(html[pos])) pos += 1;
    const name = html.slice(nameStart, pos).toLowerCase();
    while (pos < html.length && /\s/.test(html[pos])) pos += 1;

    let value = '';
    if (html[pos] === '=') {
      pos += 1;
      while (pos < html.length && /\s/.test(html[pos])) pos += 1;
      const quote = html[pos];
      if (quote === '"' || quote === "'") {
        pos += 1;
        const end = html.indexOf(quote, pos);
        value = end === -1 ? html.slice(pos) : html.slice(pos, end);
        pos = end === -1 ? html.length : end + 1;
      } else {
        const valueStart = pos;
        while (pos < html.length && !/[\s>]/.test(html[pos])) pos += 1;
        value = html.slice(valueStart, pos);
      }
    }
    if (name) attrs[name] = decodeHtmlEntities(value);
  }

  return { attrs, end: pos, selfClosing };
}

function closeElement(stack: FallbackElement[], at: number): void {
  const element = stack.pop();
  if (!element) return;
  element.contentEnd = at;
  element.endIndex = at;
}

function autoCloseOpenElements(at: number, nextTag: string, stack: FallbackElement[]): void {
  const top = (): FallbackElement | undefined =>
    stack.length > 1 ? stack[stack.length - 1] : undefined;
  const topTag = (): string => top()?.tagName.toLowerCase() ?? '';

  if (nextTag === 'li') {
    while (topTag() === 'li') closeElement(stack, at);
    return;
  }
  if (nextTag === 'dt' || nextTag === 'dd') {
    while (topTag() === 'dt' || topTag() === 'dd') closeElement(stack, at);
    return;
  }
  if (nextTag === 'p') {
    while (topTag() === 'p') closeElement(stack, at);
    return;
  }
  if (nextTag === 'tr') {
    while (topTag() === 'td' || topTag() === 'th' || topTag() === 'tr') {
      closeElement(stack, at);
    }
    return;
  }
  if (nextTag === 'td' || nextTag === 'th') {
    while (topTag() === 'td' || topTag() === 'th') closeElement(stack, at);
    return;
  }
  if (nextTag === 'thead' || nextTag === 'tbody' || nextTag === 'tfoot') {
    while (topTag() === 'td' || topTag() === 'th' || topTag() === 'tr') {
      closeElement(stack, at);
    }
    return;
  }
  if (!BLOCK_START_TAGS.has(nextTag)) return;

  // A block start tag closes an open paragraph, including inline descendants
  // (`<p>text <strong>bold` followed by `<p>next`).
  let paragraphIndex = -1;
  for (let index = stack.length - 1; index >= 1; index -= 1) {
    if (stack[index].tagName.toLowerCase() === 'p') {
      paragraphIndex = index;
      break;
    }
  }
  while (paragraphIndex >= 1 && stack.length > paragraphIndex) {
    closeElement(stack, at);
  }
}

function appendText(stack: FallbackElement[], raw: string, decoded = true): void {
  if (!raw) return;
  const parent = stack[stack.length - 1];
  parent.childNodes.push(new FallbackTextNode(decoded ? decodeHtmlEntities(raw) : raw));
}

/**
 * Parse an HTML fragment into the fallback tree.
 *
 * Returns a root with the same `childNodes` surface `parseFragment` reads on
 * `document.body`, so block recognition still runs through the one shared
 * parser and every definition's `parse`.
 */
export function parseFallbackDocument(html: string): ParentNode {
  const root = new FallbackElement('root', html, 0, 0, {});
  root.contentStart = 0;
  root.contentEnd = html.length;
  root.endIndex = html.length;
  const stack: FallbackElement[] = [root];
  let pos = 0;

  while (pos < html.length) {
    const nextTag = html.indexOf('<', pos);
    if (nextTag === -1) {
      appendText(stack, html.slice(pos));
      break;
    }
    if (nextTag > pos) appendText(stack, html.slice(pos, nextTag));
    pos = nextTag;

    if (html.startsWith('<!--', pos)) {
      const end = html.indexOf('-->', pos + 4);
      if (end === -1) break;
      pos = end + 3;
      continue;
    }
    if (html.startsWith('<!', pos) || html.startsWith('<?', pos)) {
      const end = html.indexOf('>', pos + 2);
      if (end === -1) break;
      pos = end + 1;
      continue;
    }

    if (html.startsWith('</', pos)) {
      const match = /^<\/([a-zA-Z][^\s>]*)\s*>/.exec(html.slice(pos));
      if (!match) {
        appendText(stack, '<');
        pos += 1;
        continue;
      }
      const name = match[1].toLowerCase();
      const after = pos + match[0].length;
      let matchIndex = -1;
      for (let index = stack.length - 1; index >= 1; index -= 1) {
        if (stack[index].tagName.toLowerCase() === name) {
          matchIndex = index;
          break;
        }
      }
      while (matchIndex >= 1 && stack.length > matchIndex) {
        const element = stack.pop();
        if (!element) break;
        element.contentEnd = pos;
        element.endIndex = after;
      }
      pos = after;
      continue;
    }

    const nameMatch = /^<([a-zA-Z][a-zA-Z0-9:-]*)/.exec(html.slice(pos));
    if (!nameMatch) {
      appendText(stack, '<');
      pos += 1;
      continue;
    }

    const tagName = nameMatch[1].toLowerCase();
    const parsed = parseAttributes(html, pos + nameMatch[0].length);
    autoCloseOpenElements(pos, tagName, stack);
    const element = new FallbackElement(tagName, html, pos, parsed.end, parsed.attrs);
    const parent = stack[stack.length - 1];
    parent.childNodes.push(element);

    if (parsed.selfClosing || VOID_TAGS.has(tagName)) {
      element.contentEnd = parsed.end;
      element.endIndex = parsed.end;
      pos = parsed.end;
      continue;
    }

    if (RAW_TEXT_TAGS.has(tagName)) {
      const closeRe = new RegExp(`</${tagName}\\s*>`, 'i');
      const rest = html.slice(parsed.end);
      const closeMatch = closeRe.exec(rest);
      const contentEnd = closeMatch ? parsed.end + closeMatch.index : html.length;
      if (contentEnd > parsed.end) {
        element.childNodes.push(new FallbackTextNode(html.slice(parsed.end, contentEnd)));
      }
      element.contentEnd = contentEnd;
      element.endIndex = closeMatch
        ? parsed.end + closeMatch.index + closeMatch[0].length
        : html.length;
      pos = element.endIndex;
      continue;
    }

    stack.push(element);
    pos = parsed.end;
  }

  const end = html.length;
  while (stack.length > 1) {
    const element = stack.pop();
    if (!element) break;
    element.contentEnd = end;
    element.endIndex = end;
  }

  return root as unknown as ParentNode;
}
