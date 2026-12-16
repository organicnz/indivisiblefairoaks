import { inlineHtmlFromClipboard } from '@/lib/blocks/paste';

/**
 * The DOM half of rich-text selection, links and paste, shared by the visual
 * composer, the block editor and the in-page overlay.
 *
 * All three are contenteditable surfaces over their own model. What they must
 * not have is their own idea of what a link is. The composer wraps, updates and
 * unwraps anchors by `Range`; the block editor used
 * `document.execCommand('createLink')`, which cannot prefill an existing href,
 * cannot update it in place, and does nothing at all on a collapsed selection.
 * This module is the one implementation both call.
 *
 * Client-only: it reads `window`, `document` and `Range`.
 */

/** The element a node lives in. */
export function elementFor(node: Node): HTMLElement | null {
  if (node.nodeType === Node.ELEMENT_NODE) return node as HTMLElement;
  return node.parentElement;
}

/** The contentEditable a DOM node belongs to, if any. */
export function editableForNode(node: Node): HTMLElement | null {
  return elementFor(node)?.closest<HTMLElement>('[contenteditable="true"]') ?? null;
}

/**
 * The last range the author made in each editable root.
 *
 * Tabbing from the text to a toolbar moves DOM focus, and a browser may drop
 * the live selection at that point. Remembering the range on the gestures that
 * create one — mouse-up, key-up, input, blur — lets a keyboard activation act
 * on the text the author selected rather than the caret at the end.
 */
const lastRanges = new WeakMap<HTMLElement, Range>();

function rangeStillBelongsTo(editor: HTMLElement, range: Range): boolean {
  return (
    editor.contains(range.commonAncestorContainer) && range.commonAncestorContainer.isConnected
  );
}

/** Record a range as this editor's selection for a later toolbar activation. */
export function rememberSelection(editor: HTMLElement, range?: Range | null): void {
  const selected = range ?? selectionRangeInEditor(editor);
  if (!selected || !rangeStillBelongsTo(editor, selected)) return;
  lastRanges.set(editor, selected.cloneRange());
}

/**
 * The current selection, but only when it belongs to this editor.
 *
 * A toolbar click uses `mousedown` with `preventDefault`, so the selection is
 * still the one the author made when this runs. If focus has moved to the
 * toolbar, the last range the editor remembered is used instead. A selection
 * that starts in a different field is refused rather than silently moved into
 * this editor.
 */
export function selectionRangeInEditor(editor: HTMLElement): Range | null {
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) {
    const range = selection.getRangeAt(0);
    if (editor.contains(range.commonAncestorContainer)) {
      lastRanges.set(editor, range.cloneRange());
      return range;
    }
    /*
     * A live range that touches this editor without being contained in it
     * crosses a block boundary. Refuse it: falling back to the caret this
     * editor remembered would silently move the author's cross-block selection
     * into this block. A non-collapsed range wholly in another editor is an
     * explicit choice there for the same reason. Only an absent or collapsed
     * selection falls back, which is the case where tabbing to the toolbar lost
     * the author's range.
     */
    if (range.intersectsNode(editor)) return null;
    if (!range.collapsed) return null;
  }

  const remembered = lastRanges.get(editor);
  if (remembered && rangeStillBelongsTo(editor, remembered)) return remembered.cloneRange();
  return null;
}

/** A collapsed range at the end of the editor's content. */
export function rangeAtEnd(editor: HTMLElement): Range {
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.collapse(false);
  return range;
}

/** Focus the editor and put the selection back where the command left it. */
export function focusRange(editor: HTMLElement, range: Range): void {
  editor.focus({ preventScroll: true });
  const selection = window.getSelection();
  if (!selection) return;
  selection.removeAllRanges();
  selection.addRange(range);
  lastRanges.set(editor, range.cloneRange());
}

/** Place the caret at the end, for a newly added list item or escaped link. */
export function placeCaretAtEnd(editor: HTMLElement): void {
  focusRange(editor, rangeAtEnd(editor));
}

/** The link containing the range's start, when it belongs to this editor. */
export function anchorAtRange(editor: HTMLElement, range: Range): HTMLAnchorElement | null {
  if (!rangeStillBelongsTo(editor, range)) return null;
  const element = elementFor(range.startContainer);
  const anchor = element?.closest('a') as HTMLAnchorElement | null;
  if (anchor && editor.contains(anchor)) return anchor;
  return null;
}

/**
 * Whether every character the range touches belongs to this one anchor.
 *
 * Editing a link is only unambiguous when the selection is inside it. A
 * selection that starts in a link and runs past it is a wrap, not an edit:
 * updating that anchor's href would silently change text the author did not
 * select, and wrapping the selection while leaving the anchor in place nests
 * one `<a>` inside another — which the sanitizer then splits into two links
 * with different destinations.
 */
function anchorCarriesRange(editor: HTMLElement, range: Range, anchor: HTMLAnchorElement): boolean {
  const anchorAt = (node: Node) => elementFor(node)?.closest('a') ?? null;
  if (anchorAt(range.startContainer) !== anchor || anchorAt(range.endContainer) !== anchor) {
    return false;
  }
  if (range.collapsed) return true;

  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    if (node.nodeType === Node.TEXT_NODE && range.intersectsNode(node)) {
      const owner = (node as Text).parentElement?.closest('a') ?? null;
      if (owner !== anchor) return false;
    }
    node = walker.nextNode();
  }
  return true;
}

/** The href of the link under a wholly-inside selection, for prefilling. */
export function currentLinkHref(editor: HTMLElement, range: Range | null): string {
  const selected =
    range && rangeStillBelongsTo(editor, range) ? range : selectionRangeInEditor(editor);
  if (!selected) return '';
  const anchor = anchorAtRange(editor, selected);
  if (!anchor || !anchorCarriesRange(editor, selected, anchor)) return '';
  return anchor.getAttribute('href') ?? '';
}

/** Every link the range touches, for removing a link from part of a run. */
function anchorsIntersectingRange(editor: HTMLElement, range: Range): HTMLAnchorElement[] {
  if (range.collapsed) {
    const anchor = anchorAtRange(editor, range);
    return anchor ? [anchor] : [];
  }
  return [...editor.querySelectorAll<HTMLAnchorElement>('a')].filter((anchor) =>
    range.intersectsNode(anchor)
  );
}

/** An in-page target: it has no text but it is still content. */
function isTargetAnchor(anchor: HTMLAnchorElement): boolean {
  return anchor.hasAttribute('name') || anchor.hasAttribute('id');
}

/** Text or media: what a reader can see or click inside an anchor. */
function hasTextOrMedia(anchor: HTMLAnchorElement): boolean {
  return (
    Boolean(anchor.textContent?.trim()) ||
    anchor.querySelector('img, svg, video, audio, iframe, picture') !== null
  );
}

/** An anchor with no words, target or accessible name has nothing to link. */
function hasLinkContent(anchor: HTMLAnchorElement): boolean {
  return hasTextOrMedia(anchor) || isTargetAnchor(anchor) || anchor.hasAttribute('aria-label');
}

/**
 * Remove only the anchors this insertion emptied.
 *
 * `before` holds the anchors that were already empty, and `keep` holds the
 * markers lifted out of the selection. An unrelated empty anchor survives, and
 * a named/id anchor is content even when it has no text.
 */
function removeEmptiedAnchors(
  editor: HTMLElement,
  before: Set<HTMLAnchorElement>,
  keep: Set<HTMLAnchorElement>
): void {
  for (const candidate of editor.querySelectorAll('a')) {
    if (keep.has(candidate) || before.has(candidate) || hasLinkContent(candidate)) continue;
    candidate.remove();
  }
}

/** Move a tag's children into its parent and return a range over them. */
export function unwrapElement(tag: HTMLElement): Range | null {
  const parent = tag.parentNode;
  if (!parent) return null;
  const first = tag.firstChild;
  const last = tag.lastChild;
  while (tag.firstChild) parent.insertBefore(tag.firstChild, tag);
  parent.removeChild(tag);
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStartBefore(first);
  range.setEndAfter(last);
  return range;
}

/**
 * A usable range for this editor: the captured one when it still belongs to
 * the document, otherwise the live or remembered selection.
 */
function usableRange(editor: HTMLElement, captured: Range | null): Range | null {
  if (captured && rangeStillBelongsTo(editor, captured)) return captured;
  return selectionRangeInEditor(editor);
}

/**
 * Replace the selection (or place at the caret) with sanitized inline HTML.
 *
 * The caller owns the HTML: this function never questions it. Every paste path
 * runs the fragment through `src/lib/blocks/paste.ts` first, so the editor's
 * inline vocabulary and the site's link rule are applied before anything
 * reaches the DOM.
 *
 * Returns false when there is nothing to insert, so a caller can leave the
 * document and its model alone.
 */
export function insertHtmlAtSelection(editor: HTMLElement, html: string): boolean {
  if (!html) return false;
  const range = selectionRangeInEditor(editor) ?? rangeAtEnd(editor);
  range.deleteContents();

  const template = document.createElement('template');
  template.innerHTML = html;
  const fragment = template.content;
  const last = fragment.lastChild;
  if (!last) return false;

  range.insertNode(fragment);
  focusAfter(editor, last);
  return true;
}

/**
 * Replace the selection (or place at the caret) with literal text.
 *
 * A code block is the one surface whose model is text, not inline HTML. Its
 * paste goes here so a `<strong>` cannot appear inside a `<pre>`, and the
 * clipboard's line breaks stay line breaks.
 */
export function insertTextAtSelection(editor: HTMLElement, text: string): boolean {
  if (!text) return false;
  const range = selectionRangeInEditor(editor) ?? rangeAtEnd(editor);
  range.deleteContents();
  const node = document.createTextNode(text);
  range.insertNode(node);
  focusAfter(editor, node);
  return true;
}

/** Add a line break without letting the browser create a `<div>` wrapper. */
export function insertLineBreakAtSelection(editor: HTMLElement): void {
  const range = selectionRangeInEditor(editor) ?? rangeAtEnd(editor);
  const br = document.createElement('br');
  range.deleteContents();
  range.insertNode(br);
  const after = document.createRange();
  after.setStartAfter(br);
  after.collapse(true);
  focusRange(editor, after);
}

/** The two representations a clipboard event carries. */
export interface ClipboardContent {
  html: string;
  text: string;
}

export interface InlinePasteOptions {
  /** For a surface whose model is text: insert the text, not inline HTML. */
  plainText?: boolean;
  /** For a single-line value: turn block boundaries into one space. */
  oneLine?: boolean;
}

/**
 * Whether the paste would land inside an anchor this editor already owns.
 *
 * The session element is not the insertion point: a paragraph can hold several
 * links, and the caret can be in one of them while the session started on the
 * paragraph. A link inserted there would nest one `<a>` inside another, which
 * is invalid markup and would be split into two destinations on publish.
 */
export function selectionInsideAnchor(editor: HTMLElement): boolean {
  const range = selectionRangeInEditor(editor);
  if (!range) return false;
  const anchor = elementFor(range.startContainer)?.closest('a') ?? null;
  return Boolean(anchor && editor.contains(anchor));
}

/**
 * The safe inline HTML for a paste into this editor, or '' when there is none.
 *
 * The conversion belongs to `src/lib/blocks/paste.ts`. This function adds the
 * one decision that needs the live selection: links are dropped when the
 * insertion point is inside an existing anchor. A single-line surface passes
 * `oneLine`, so a multi-block paste becomes words separated by spaces rather
 * than a `<br>` the model would flatten to nothing.
 */
export function inlinePasteHtml(
  editor: HTMLElement,
  content: ClipboardContent,
  { oneLine = false }: Pick<InlinePasteOptions, 'oneLine'> = {}
): string {
  if (!content.html && !content.text) return '';
  let safe = inlineHtmlFromClipboard(content.html, content.text, {
    links: !selectionInsideAnchor(editor),
  });
  if (oneLine && safe) safe = safe.replace(/(?:<br\s*\/?>\s*)+/gi, ' ');
  return safe;
}

/**
 * Paste into one inline-rich editable region, through the shared pipeline.
 *
 * Returns false when nothing was inserted, so a caller can leave its own value
 * alone. A plain-text surface (a code block) takes the clipboard's text and
 * never gains inline tags.
 */
export function pasteInlineAtSelection(
  editor: HTMLElement,
  content: ClipboardContent,
  { plainText = false, oneLine = false }: InlinePasteOptions = {}
): boolean {
  if (plainText) return insertTextAtSelection(editor, content.text);
  const safe = inlinePasteHtml(editor, content, { oneLine });
  return safe ? insertHtmlAtSelection(editor, safe) : false;
}

/** Focus immediately after an inserted or updated anchor. */
function focusAfter(editor: HTMLElement, node: Node): void {
  const range = document.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  focusRange(editor, range);
}

const TARGET_WRAP_REFUSAL =
  'That selection crosses an in-page anchor with linked text. Link the text on either side of it instead.';

/**
 * A named/id anchor with its own text cannot join one new link without either
 * losing the target or moving its visible text out of order. Editing it in
 * place is fine; wrapping a wider selection across it is not.
 */
function contentTargetIntersects(editor: HTMLElement, range: Range): boolean {
  const existing = anchorAtRange(editor, range);
  if (existing && anchorCarriesRange(editor, range, existing)) return false;
  if (range.collapsed) return false;
  return [...editor.querySelectorAll('a')].some(
    (anchor) => isTargetAnchor(anchor) && hasTextOrMedia(anchor) && range.intersectsNode(anchor)
  );
}

/** Why a link cannot be applied over this selection, or null when it can. */
export function linkInsertionRefusal(
  editor: HTMLElement,
  capturedRange: Range | null
): string | null {
  const range = usableRange(editor, capturedRange) ?? rangeAtEnd(editor);
  return contentTargetIntersects(editor, range) ? TARGET_WRAP_REFUSAL : null;
}

/**
 * Insert or update a link over the captured selection.
 *
 * A selection wholly inside one anchor updates it in place, so editing a link
 * keeps the whole link and does not nest a second `<a>` inside the first. Any
 * wider selection is a wrap: anchors inside the extracted content are unwrapped
 * first, so the result is one anchor rather than invalid nested markup that the
 * sanitizer would split into two different destinations. Empty markers — named
 * targets, icon-only anchors, an empty link that was already there — have no
 * text to unwrap, so they are lifted out instead of deleted. A named/id anchor
 * with its own text is refused rather than reordered.
 *
 * Returns false when the selection crosses a content-bearing in-page target, in
 * which case nothing changed. Callers that can show the reason should ask
 * `linkInsertionRefusal` first. With no selection, the href is also the link
 * text — the useful default for a pasted URL, and the only way Ctrl/⌘+K can
 * create a link without a pointer selection.
 */
export function insertLinkAtSelection(
  editor: HTMLElement,
  href: string,
  capturedRange: Range | null
): boolean {
  const range = usableRange(editor, capturedRange) ?? rangeAtEnd(editor);
  if (contentTargetIntersects(editor, range)) return false;

  const existing = anchorAtRange(editor, range);
  if (existing && anchorCarriesRange(editor, range, existing)) {
    existing.setAttribute('href', href);
    focusAfter(editor, existing);
    return true;
  }

  const anchor = document.createElement('a');
  anchor.setAttribute('href', href);

  if (range.collapsed) {
    anchor.textContent = href;
    range.insertNode(anchor);
  } else {
    // Snapshot before extraction: only anchors this operation empties may be
    // removed afterwards. An unrelated empty anchor is still the author's.
    const emptyBefore = new Set(
      [...editor.querySelectorAll('a')].filter((candidate) => !hasLinkContent(candidate))
    );
    const fragment = range.extractContents();
    const markers: HTMLAnchorElement[] = [];
    for (const nested of fragment.querySelectorAll('a')) {
      if (!hasTextOrMedia(nested)) {
        // Empty markers cannot be nested inside the new link, and unwrapping
        // them would delete a target or an icon. Lift them out intact.
        markers.push(nested);
        nested.remove();
      } else {
        unwrapElement(nested);
      }
    }
    anchor.appendChild(fragment);
    range.insertNode(anchor);

    for (const marker of markers) anchor.before(marker);
    removeEmptiedAnchors(editor, emptyBefore, new Set([anchor, ...markers]));
  }
  focusAfter(editor, anchor);
  return true;
}

/**
 * Remove every link the selection touches while keeping its text and children.
 *
 * Unwrapping, not deleting, is the point: a link is inline formatting like
 * bold, so the block's copy has to survive with only the anchor stripped. The
 * rest of the block HTML — bold, italic, surrounding text — is untouched.
 *
 * Returns false when there was no link to remove, so a caller can leave the
 * document and its model alone.
 */
export function unlinkSelection(editor: HTMLElement, capturedRange: Range | null = null): boolean {
  const range = usableRange(editor, capturedRange) ?? rangeAtEnd(editor);
  const anchors = anchorsIntersectingRange(editor, range);
  if (anchors.length === 0) return false;

  let restored: Range | null = null;
  for (const anchor of anchors) {
    if (!anchor.isConnected) continue;
    const next = unwrapElement(anchor);
    if (next) restored = next;
  }
  focusRange(editor, restored ?? rangeAtEnd(editor));
  return true;
}
