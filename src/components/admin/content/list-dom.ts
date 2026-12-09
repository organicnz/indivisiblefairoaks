/**
 * The DOM half of a list block.
 *
 * A list is one block with several contentEditables, so it needs selection and
 * caret rules a textual block does not. Keeping them here, rather than in the
 * already large `BlockEditor`, gives the same list item walk to the model
 * bridge, the link commit and the keyboard path.
 */

import { focusRange, placeCaretAtEnd } from '@/lib/rich-text-dom';

/** The direct <li> children of a list block's root. */
export function listItemsIn(root: HTMLElement): HTMLElement[] {
  return Array.from(root.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement && child.tagName === 'LI'
  );
}

/** The list block's serializable item HTML, read from its root. */
export function listItemHtml(root: HTMLElement): string[] {
  return listItemsIn(root).map((item) => item.innerHTML);
}

/** Serialize a cloned range as the HTML a list item stores. */
function fragmentHtml(fragment: DocumentFragment): string {
  const wrapper = document.createElement('div');
  wrapper.appendChild(fragment);
  return wrapper.innerHTML;
}

/**
 * Split a list item at the caret, returning the HTML on each side.
 *
 * A list item is a contentEditable, so the caret is the browser's Range and not
 * an offset into the stored string. Nested formatting survives the split
 * because the Range's cloned contents include the ancestors it crosses.
 */
export function splitListItemAtCaret(item: HTMLElement): { before: string; after: string } {
  const selection = window.getSelection();
  if (!selection?.rangeCount) return { before: item.innerHTML, after: '' };
  const live = selection.getRangeAt(0);
  if (!item.contains(live.startContainer)) return { before: item.innerHTML, after: '' };

  const caret = live.cloneRange();
  if (!caret.collapsed) caret.deleteContents();
  caret.collapse(true);

  const before = document.createRange();
  before.selectNodeContents(item);
  before.setEnd(caret.startContainer, caret.startOffset);

  const after = document.createRange();
  after.selectNodeContents(item);
  after.setStart(caret.startContainer, caret.startOffset);

  return {
    before: fragmentHtml(before.cloneContents()),
    after: fragmentHtml(after.cloneContents()),
  };
}

/** Focus one item in a list, at its start or end. */
export function focusListItemAt(root: HTMLElement, index: number, atEnd = true): void {
  const item = listItemsIn(root)[index];
  if (!item) return;
  item.setAttribute('contenteditable', 'true');
  if (atEnd) {
    placeCaretAtEnd(item);
    return;
  }
  const range = document.createRange();
  range.selectNodeContents(item);
  range.collapse(true);
  focusRange(item, range);
}
