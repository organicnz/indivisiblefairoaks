import { placeCaretAtEnd } from '@/lib/rich-text-dom';
import type { EditableTabDirection } from '../../useContentEditableBinding';

const TABLE_SCOPE_SELECTOR = '[data-table-editor-scope]';
const TABLE_CELL_SELECTOR = '[data-editor-table-cell]';
const CELL_WRAPPER_SELECTOR = '[data-editor-table-cell-wrapper]';
const TABBABLE_SELECTOR =
  'a[href], button, input, select, textarea, summary, [tabindex], [contenteditable="true"]';

function isTabbable(element: HTMLElement): boolean {
  if (element.hasAttribute('disabled')) return false;
  if (element.getAttribute('tabindex') === '-1') return false;
  if (element instanceof HTMLInputElement && element.type === 'hidden') return false;
  if (element.closest('[hidden], [inert], [aria-hidden="true"]')) return false;
  return true;
}

/**
 * Whether a keyboard control lies between two cells.
 *
 * The formatting toolbar inside the current cell is excluded because F10
 * focuses it directly and Tab is moving the author out of the editing surface;
 * every other focusable control must stay in normal Tab order. A studio column
 * header has reorder and delete buttons before the next header, and a row has
 * reorder/delete buttons before the next row, so those gaps are deliberately
 * left to the browser instead of being skipped.
 */
function hasTabbableBetween(
  scope: Element,
  from: HTMLElement,
  to: HTMLElement,
  currentWrapper: Element | null
): boolean {
  for (const element of scope.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)) {
    if (element === from || element === to) continue;
    if (currentWrapper?.contains(element)) continue;
    if (!isTabbable(element)) continue;
    const afterFrom = from.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING;
    const beforeTo = element.compareDocumentPosition(to) & Node.DOCUMENT_POSITION_FOLLOWING;
    if (afterFrom && beforeTo) return true;
  }
  return false;
}

/**
 * Move keyboard focus to the next or previous table cell in reading order.
 *
 * Both table presentations render cells in one scoped subtree: the inline
 * grid in header-first, row-major order, and the composer studio with column
 * headers then data rows. Walking that subtree means one navigation rule works
 * for both and places the caret at the end of the destination cell. If another
 * keyboard control sits between the cells, or there is no next cell, this
 * returns false so the browser keeps its normal Tab order and no action button
 * becomes unreachable.
 */
export function moveTableCellFocus(
  editor: HTMLElement | null,
  direction: EditableTabDirection
): boolean {
  if (!editor) return false;
  const scope = editor.closest(TABLE_SCOPE_SELECTOR);
  if (!scope) return false;
  const cells = Array.from(scope.querySelectorAll<HTMLElement>(TABLE_CELL_SELECTOR));
  const index = cells.indexOf(editor);
  if (index === -1) return false;
  const target = cells[index + (direction === 'forward' ? 1 : -1)];
  if (!target) return false;

  const currentWrapper = editor.closest(CELL_WRAPPER_SELECTOR);
  const lower = direction === 'forward' ? editor : target;
  const upper = direction === 'forward' ? target : editor;
  if (hasTabbableBetween(scope, lower, upper, currentWrapper)) return false;

  placeCaretAtEnd(target);
  target.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  return true;
}
