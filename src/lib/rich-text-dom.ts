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

/** The href of the link under the range, for prefilling a link editor. */
export function currentLinkHref(editor: HTMLElement, range: Range | null): string {
  const selected =
    range && rangeStillBelongsTo(editor, range) ? range : selectionRangeInEditor(editor);
  return selected ? (anchorAtRange(editor, selected)?.getAttribute('href') ?? '') : '';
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
 * An existing anchor under the range is updated in place, so editing a link
 * cannot nest a second `<a>` inside the first. With no selection, the href is
 * also the link text — the useful default for a pasted URL, and the only way
 * Ctrl/⌘+K can create a link without a pointer selection.
 */
export function insertLinkAtSelection(
  editor: HTMLElement,
  href: string,
  capturedRange: Range | null
): void {
  const range = usableRange(editor, capturedRange) ?? rangeAtEnd(editor);
  const existing = anchorAtRange(editor, range);
  if (existing) {
    existing.setAttribute('href', href);
    focusAfter(editor, existing);
    return;
  }

  const anchor = document.createElement('a');
  anchor.setAttribute('href', href);
  if (range.collapsed) {
    anchor.textContent = href;
  } else {
    anchor.appendChild(range.extractContents());
  }
  range.insertNode(anchor);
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
