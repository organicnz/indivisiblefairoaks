import { focusRange, rangeAtEnd, selectionRangeInEditor } from '@/lib/rich-text-dom';

export {
  currentLinkHref,
  focusRange,
  insertHtmlAtSelection,
  insertLinkAtSelection,
  insertTextAtSelection,
  linkInsertionRefusal,
  pasteInlineAtSelection,
  placeCaretAtEnd,
  rangeAtEnd,
  rememberSelection,
  selectionRangeInEditor,
  unlinkSelection,
} from '@/lib/rich-text-dom';

export {
  EMPTY_SELECTION_FORMAT,
  readSelectionFormat,
  type SelectionFormat,
} from '@/lib/rich-text-format';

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
