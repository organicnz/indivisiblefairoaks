import { type Block, type ContentBlock, isTextualBlock } from '@/lib/blocks';
import { pasteInlineAtSelection } from '@/lib/rich-text-dom';

/**
 * Elements whose `innerHTML` is a block's own editable content.
 *
 * A block's root in the DOM is normally one of these: a paragraph is a `<p>`, a
 * heading an `<h2>`, a callout a `<div class="cw-callout">`. Reading such an
 * element's `innerHTML` is exactly reading the content the block model stores.
 *
 * A `<section>`, `<div>` or `<main>` *layout* wrapper is deliberately absent.
 * On a coded page a block's DOM address is the section that renders it, so
 * reading the wrapper's `innerHTML` would save every sibling block as one
 * block's `html` — inflating the body past `MAX_BODY_BYTES` and making "This
 * page is too large to save" fire on every later save.
 */
const TEXT_CONTENT_TAGS: ReadonlySet<string> = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'pre',
  'li',
  'dd',
  'dt',
  'figcaption',
  'td',
  'th',
]);

/**
 * Divs that are a block's own root even though the tag is generic.
 *
 * `serializeBlock` gives a callout and a button a `<div>` root carrying a `cw-`
 * structural class, so those two are content, not layout.
 */
const TEXT_CONTENT_ROOT_CLASSES = ['cw-callout', 'cw-action'] as const;

function isTextContentRoot(element: HTMLElement): boolean {
  if (TEXT_CONTENT_TAGS.has(element.tagName.toLowerCase())) return true;
  return TEXT_CONTENT_ROOT_CLASSES.some((className) => element.classList.contains(className));
}

/**
 * The element whose `innerHTML` is the content of the block being committed.
 *
 * The inline session's element is often a child of the block's rendered root —
 * a link or a `<strong>` inside a paragraph — so the block's own content is
 * read from the nearest textual ancestor rather than from the session element.
 *
 * Climbing stops at the block root, and the block root is accepted only when it
 * is itself a content root (`<p>`, `<h2>`, a `cw-callout` div, …). That bound is
 * the fix for "This page is too large to save": on a coded page the block
 * resolves to a `<section>`, and a `<section>`'s `innerHTML` is the whole
 * section, not the block.
 *
 * Returns null when no content root can be found — the caller must not persist
 * a layout wrapper's markup as a block's content.
 */
export function resolveBlockContentRoot(
  element: HTMLElement,
  blockRoot: HTMLElement | null
): HTMLElement | null {
  if (!blockRoot?.contains(element)) {
    return isTextContentRoot(element) ? element : null;
  }
  let node: HTMLElement | null = element;
  while (node && node !== blockRoot) {
    if (isTextContentRoot(node)) return node;
    node = node.parentElement;
  }
  return isTextContentRoot(blockRoot) ? blockRoot : null;
}

/**
 * The anchor the caret or selection is in, when there is one.
 *
 * A paragraph can contain several links. Choosing the first one would send an
 * edit meant for the second link to the first, which is worse than refusing:
 * the operator cannot see which destination was changed. The selection is
 * therefore authoritative, then the session element itself, and a single
 * unambiguous anchor is the only fallback.
 */
export function resolveInlineAnchor(root: HTMLElement): HTMLAnchorElement | null {
  const selection = typeof window === 'undefined' ? null : window.getSelection();
  const node = selection?.anchorNode ?? null;
  const candidate =
    node === null
      ? null
      : node.nodeType === Node.ELEMENT_NODE
        ? (node as Element)
        : node.parentElement;
  const selected = candidate?.closest('a') ?? null;
  if (selected && root.contains(selected)) return selected as HTMLAnchorElement;
  if (root.tagName === 'A') return root as HTMLAnchorElement;
  const anchors = root.querySelectorAll('a');
  return anchors.length === 1 ? (anchors[0] as HTMLAnchorElement) : null;
}

/** The paste listener installed on each open inline-edit element. */
const inlinePasteDetachers = new WeakMap<HTMLElement, () => void>();

function detachInlinePaste(element: HTMLElement): void {
  inlinePasteDetachers.get(element)?.();
  inlinePasteDetachers.delete(element);
}

/**
 * Route a live inline edit's paste through the shared clipboard pipeline.
 *
 * The overlay edits page DOM directly, so React's `onPaste` is not available
 * and the browser's default insertion would put the clipboard's own block
 * markup inside the element being edited. A paragraph would receive `<p>` or
 * `<table>`, and the session commits that element's `innerHTML` as one block.
 *
 * The session is one editable region, not a block list, so a multi-block paste
 * is flattened to safe inline runs with `<br><br>` between them. The persisted
 * shape does not change: a paragraph is still one `html` string, a list item is
 * still one item. `pasteInlineAtSelection` owns the conversion and the link
 * rule at the caret; a code block takes literal text, and a button or data
 * point stays on one line.
 *
 * The listener is removed by `closeInlineEditElement`, which every commit, cancel
 * and forced exit already calls.
 */
export function attachInlinePaste(element: HTMLElement): void {
  detachInlinePaste(element);

  const onPaste = (event: ClipboardEvent) => {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const html = clipboard.getData('text/html');
    const text = clipboard.getData('text/plain');
    if (!html && !text) return;

    event.preventDefault();
    pasteInlineAtSelection(
      element,
      { html, text },
      {
        plainText: Boolean(element.closest('pre, code')),
        oneLine: element.matches('button, [data-data-point]'),
      }
    );
    // The inline toolbar's word count listens for input on the element.
    element.dispatchEvent(new Event('input', { bubbles: true }));
  };

  element.addEventListener('paste', onPaste);
  inlinePasteDetachers.set(element, () => element.removeEventListener('paste', onPaste));
}

/**
 * Close an inline edit without leaving editor state in the document.
 *
 * `contenteditable` and `visual-inline-active` are editor state, not content.
 * Leaving them on a child element means the next block read serializes them
 * into the saved HTML, so the saved page contains `contenteditable="false"`
 * forever.
 */
export function closeInlineEditElement(element: HTMLElement): void {
  detachInlinePaste(element);
  // jsdom records the property separately from the attribute; setting the
  // property first keeps both views false, then the attribute is removed so
  // the next block read cannot persist it.
  element.contentEditable = 'false';
  element.removeAttribute('contenteditable');
  element.classList.remove('visual-inline-active');
  if (element.getAttribute('class') === '') element.removeAttribute('class');
}

/**
 * Text inside a quote or callout is stored as the inline HTML the container
 * wraps; the renderer adds a lone `<p>` around it. Reading the `<p>`'s innerHTML
 * back instead of its wrapper keeps a live edit or conversion from nesting one
 * paragraph inside another.
 */
function textualContentHtml(contentRoot: HTMLElement): string {
  const meaningful = [...contentRoot.childNodes].filter(
    (node) => node.nodeType !== Node.TEXT_NODE || (node.textContent ?? '').trim().length > 0
  );
  const only = meaningful.length === 1 ? meaningful[0] : null;
  if (only instanceof HTMLElement && only.tagName.toLowerCase() === 'p') {
    return only.innerHTML;
  }
  return contentRoot.innerHTML;
}

/**
 * A clean copy of a live content element, without the inline session's DOM
 * state. An active session sets `contenteditable` and `visual-inline-active`
 * on its element; reading the parent's `innerHTML` before closing would copy
 * those editor-only attributes into the saved block.
 */
function cleanContentCopy(element: HTMLElement): HTMLElement {
  const clone = element.cloneNode(true) as HTMLElement;
  const all = [clone, ...clone.querySelectorAll<HTMLElement>('*')];
  for (const node of all) {
    node.removeAttribute('contenteditable');
    node.classList.remove('visual-inline-active');
    if (node.getAttribute('class') === '') node.removeAttribute('class');
  }
  return clone;
}

/**
 * Read the block the inline session is editing from the live DOM.
 *
 * Both the commit path and block conversion need the same view of the edited
 * block: inline HTML for textual blocks, items for lists, text for code and
 * the label/href for a button, with editor-only attributes stripped. Keeping
 * one reader in this module keeps those two write paths from drifting.
 *
 * An inline session can start on a child element — a link, a strong run, an
 * `<li>` — so the block's own content is resolved from its content root and
 * layout wrappers are refused. Returns null when the edit has no block-sized
 * content root or the block type has no inline representation.
 */
export function readLiveInlineBlock(
  block: Block,
  element: HTMLElement,
  blockRoot: HTMLElement | null
): ContentBlock | null {
  if (block.type === 'row' || block.type === 'unsupported') return null;
  if (blockRoot && blockRoot !== element && !blockRoot.contains(element)) return null;
  const contentRoot = resolveBlockContentRoot(element, blockRoot);
  if (!contentRoot) return null;

  if (block.type === 'bulletList' || block.type === 'orderedList') {
    const listRoot = blockRoot?.matches('ul, ol')
      ? blockRoot
      : (contentRoot.closest('ul, ol') ?? blockRoot?.closest('ul, ol') ?? null);
    if (!listRoot) return null;
    const items = Array.from(listRoot.children)
      .filter((child): child is HTMLLIElement => child.tagName.toLowerCase() === 'li')
      .map((item) => cleanContentCopy(item).innerHTML);
    return items.length > 0 ? { ...block, items } : null;
  }

  if (block.type === 'code') {
    return { ...block, text: cleanContentCopy(contentRoot).textContent ?? '' };
  }

  if (block.type === 'button') {
    const anchor =
      contentRoot.tagName.toLowerCase() === 'a'
        ? (contentRoot as HTMLAnchorElement)
        : (contentRoot.querySelector('a') ?? blockRoot?.querySelector('a') ?? null);
    const label = (cleanContentCopy(contentRoot).textContent ?? '').trim();
    return {
      ...block,
      label: label || block.label,
      ...(anchor ? { href: anchor.getAttribute('href') || block.href } : {}),
    };
  }

  if (isTextualBlock(block)) {
    return { ...block, html: textualContentHtml(cleanContentCopy(contentRoot)) };
  }

  return null;
}

/** Block types whose text an inline session can represent in the saved model. */
export const INLINE_EDITABLE_BLOCK_TYPES: ReadonlySet<Block['type']> = new Set([
  'heading',
  'paragraph',
  'quote',
  'callout',
  'button',
  'bulletList',
  'orderedList',
  'code',
]);

/**
 * The shape of an `id` attribute, shared by both anchor checks.
 *
 * `(?:^|\s)`, not `\b`: a word boundary also matches the `id` inside
 * `data-id`, which would report a collision that is not one. The composer's
 * save guard and its live warning both build from this string, so the two
 * cannot disagree about what counts as an anchor.
 */
const ANCHOR_ATTRIBUTE_PREFIX = String.raw`(?:^|\s)id=["']`;

/** Every id a block carries, or every id on the page but one block's. */
export function collectAnchorIds(blocks: Block[], exceptIndex: number | null = null): string[] {
  const ids: string[] = [];
  blocks.forEach((block, index) => {
    if (index === exceptIndex) return;
    // A shell block's root id is no longer inside its `html`; the model owns it.
    if (block.shell?.anchorId) ids.push(block.shell.anchorId);
    if (!('html' in block) || typeof block.html !== 'string') return;
    const pattern = new RegExp(`${ANCHOR_ATTRIBUTE_PREFIX}([^"']+)["']`, 'gi');
    for (const match of block.html.matchAll(pattern)) {
      if (match[1]) ids.push(match[1]);
    }
  });
  return ids;
}

/**
 * The index of another block that already owns `anchorId`, or `null` if free.
 *
 * An `id` identifies exactly one element. Two blocks carrying the same one
 * produces invalid HTML, breaks every in-page link that meant the first of
 * them, and fails the composer's own accessibility audit — so the write is
 * refused with a message naming the conflict, rather than silently minting a
 * duplicate or silently renaming what the operator typed.
 */
export function findAnchorOwner(
  blocks: Block[],
  blockIndex: number,
  anchorId: string
): number | null {
  const escaped = anchorId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`${ANCHOR_ATTRIBUTE_PREFIX}${escaped}["']`, 'i');
  const wanted = anchorId.toLowerCase();
  for (let i = 0; i < blocks.length; i += 1) {
    if (i === blockIndex) continue;
    const block = blocks[i];
    if (block.shell?.anchorId?.toLowerCase() === wanted) return i;
    if ('html' in block && typeof block.html === 'string' && pattern.test(block.html)) {
      return i;
    }
  }
  return null;
}

/**
 * Give a refreshed document the ids of the blocks the panel is still editing.
 *
 * A reload parses `content.body` again, and `parseHtml` mints fresh ids; the
 * composer keys an editing session by id. Without this carry-over a page-side
 * refresh reads as "a different block" even though it is the same paragraph in
 * the same place, and the inspector rebuilds the draft from markup — silently
 * discarding whatever the operator had not applied yet.
 *
 * Only the blocks that are part of the live session are mapped: the block the
 * panel has open, the multi-selection, and the batch target snapshot. A block
 * nobody is holding keeps its fresh id, so a refresh cannot make two unrelated
 * blocks look like one. Mapping is positional on purpose — the same index is
 * the same place on the page, and a block that has moved is still the block the
 * operator is looking at.
 */
export function carrySessionBlockIds(
  next: readonly Block[],
  previous: readonly Block[],
  session: {
    openIndex: number | null;
    selectedIds: readonly string[];
    batchIds: readonly string[];
  }
): Block[] {
  const idByIndex = new Map<number, string>();
  const bind = (index: number, id: string | undefined) => {
    if (!id || index < 0 || index >= next.length) return;
    idByIndex.set(index, id);
  };

  bind(
    session.openIndex ?? -1,
    session.openIndex !== null ? previous[session.openIndex]?.id : undefined
  );
  for (const id of new Set([...session.selectedIds, ...session.batchIds])) {
    bind(
      previous.findIndex((block) => block.id === id),
      id
    );
  }

  if (idByIndex.size === 0) return [...next];
  return next.map((block, index) => {
    const id = idByIndex.get(index);
    return id ? { ...block, id } : block;
  });
}

/**
 * The full address a document at `pathname` belongs to.
 *
 * React supplies the pathname; the search string and hash live only in the
 * browser. Preserving them matters because `?region=` is part of the document
 * address: restoring only `/about` would silently reopen the whole page instead
 * of the copy region the operator was editing.
 */
export function routeForPathname(pathname: string): string {
  if (typeof window === 'undefined') return pathname;
  return `${pathname}${window.location.search}${window.location.hash}`;
}
