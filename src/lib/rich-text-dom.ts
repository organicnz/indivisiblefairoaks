/**
 * The DOM half of rich-text selection and links, shared by the visual composer
 * and the block editor.
 *
 * Both are contenteditable surfaces over their own model. What they must not
 * have is their own idea of what a link is. The composer wraps, updates and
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

/** An anchor with no words, target or media has nothing to link. */
function hasLinkContent(anchor: HTMLAnchorElement): boolean {
  return (
    Boolean(anchor.textContent?.trim()) ||
    isTargetAnchor(anchor) ||
    anchor.hasAttribute('aria-label') ||
    anchor.querySelector('img, svg, video, audio, iframe, picture') !== null
  );
}

/**
 * Remove only the anchors this insertion emptied.
 *
 * `before` holds the anchors that were already empty, so an unrelated empty
 * anchor survives the operation. Targets are never removed: a named or id
 * anchor is content even when it has no text.
 */
function removeEmptiedAnchors(
  editor: HTMLElement,
  before: Set<HTMLAnchorElement>,
  keep: HTMLAnchorElement
): void {
  for (const candidate of editor.querySelectorAll('a')) {
    if (candidate === keep || before.has(candidate) || hasLinkContent(candidate)) continue;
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

/** Focus immediately after an inserted or updated anchor. */
function focusAfter(editor: HTMLElement, node: Node): void {
  const range = document.createRange();
  range.setStartAfter(node);
  range.collapse(true);
  focusRange(editor, range);
}

/**
 * Insert or update a link over the captured selection.
 *
 * A selection wholly inside one anchor updates it in place, so editing a link
 * keeps the whole link and does not nest a second `<a>` inside the first. Any
 * wider selection is a wrap: anchors inside the extracted content are unwrapped
 * first, so the result is one anchor rather than invalid nested markup that the
 * sanitizer would split into two different destinations. Named/id targets are
 * lifted out instead, because they mark a destination rather than text. With no
 * selection, the href is also the link text — the useful default for a pasted
 * URL, and the only way Ctrl/⌘+K can create a link without a pointer selection.
 */
export function insertLinkAtSelection(
  editor: HTMLElement,
  href: string,
  capturedRange: Range | null
): void {
  const range = usableRange(editor, capturedRange) ?? rangeAtEnd(editor);
  const existing = anchorAtRange(editor, range);
  if (existing && anchorCarriesRange(editor, range, existing)) {
    existing.setAttribute('href', href);
    focusAfter(editor, existing);
    return;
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
    const targets: HTMLAnchorElement[] = [];
    for (const nested of fragment.querySelectorAll('a')) {
      if (isTargetAnchor(nested)) {
        targets.push(nested);
        nested.remove();
      } else {
        unwrapElement(nested);
      }
    }
    anchor.appendChild(fragment);
    range.insertNode(anchor);

    // A target inside the selection is lifted out: it must not be nested inside
    // another anchor, and deleting it would break every existing in-page link.
    for (const target of targets) anchor.before(target);
    removeEmptiedAnchors(editor, emptyBefore, anchor);
  }
  focusAfter(editor, anchor);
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
