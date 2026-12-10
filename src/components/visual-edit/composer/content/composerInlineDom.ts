import { focusRange, rangeAtEnd, selectionRangeInEditor } from '@/lib/rich-text-dom';

export {
  currentLinkHref,
  focusRange,
  insertLinkAtSelection,
  linkInsertionRefusal,
  placeCaretAtEnd,
  rangeAtEnd,
  rememberSelection,
  selectionRangeInEditor,
  unlinkSelection,
} from '@/lib/rich-text-dom';

export {
  applyInlineFormat,
  EMPTY_SELECTION_FORMAT,
  INLINE_TEXT_COMMANDS,
  type InlineTagCommand,
  type InlineTextCommand,
  readSelectionFormat,
  type SelectionFormat,
} from '@/lib/rich-text-format';

/** Insert plain text, turning newlines into `<br>` rather than block markup. */
export function insertPlainTextAtSelection(editor: HTMLElement, text: string): void {
  if (!text) return;
  const range = selectionRangeInEditor(editor) ?? rangeAtEnd(editor);
  range.deleteContents();

  const fragment = document.createDocumentFragment();
  const lines = text.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    if (index > 0) fragment.appendChild(document.createElement('br'));
    if (line) fragment.appendChild(document.createTextNode(line));
  }
  if (!fragment.firstChild) return;

  const last = fragment.lastChild;
  range.insertNode(fragment);
  if (!last) return;
  const after = document.createRange();
  after.setStartAfter(last);
  after.collapse(true);
  focusRange(editor, after);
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
