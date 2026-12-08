'use client';

/**
 * The inline formatting vocabulary and its DOM application.
 *
 * This used to live beside the visual editor's toolbar, which made the editor
 * family depend on a visual-surface component for its command semantics. It is
 * the other half of `Editor.InlineRegion`: the region owns which editable and
 * range a command applies to, and this module owns what the command does.
 *
 * Link commands are intentionally not implemented here. A dialog validates the
 * URL and preserves the selection across focus changes; a browser prompt
 * cannot, and there is deliberately no fallback to one. The link surfaces call
 * this function for inline formatting, never for `link`/`editLink`.
 */

export type InlineFormatCommand =
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strikethrough'
  | 'code'
  | 'highlight'
  | 'bulletList'
  | 'orderedList'
  | 'link'
  | 'unlink'
  | 'clear'
  | 'editLink'
  | 'h2'
  | 'h3'
  | 'paragraph';

/** The full inline vocabulary in toolbar order, so surfaces do not re-list it. */
export const INLINE_FORMAT_COMMANDS: readonly InlineFormatCommand[] = [
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'code',
  'highlight',
  'bulletList',
  'orderedList',
  'link',
  'unlink',
  'clear',
  'editLink',
  'h2',
  'h3',
  'paragraph',
];

/** Wraps or unwraps the active DOM selection with an inline element. */
export function wrapSelectionWithTag(tagName: string, className?: string) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return;
  const range = selection.getRangeAt(0);
  const selectedText = range.toString();
  if (!selectedText) return;

  const parent = range.commonAncestorContainer.parentElement;
  if (parent && parent.tagName.toLowerCase() === tagName.toLowerCase()) {
    const textNode = document.createTextNode(parent.textContent || '');
    parent.replaceWith(textNode);
    return;
  }

  const el = document.createElement(tagName);
  if (className) el.className = className;
  el.textContent = selectedText;
  range.deleteContents();
  range.insertNode(el);
}

/**
 * Applies a command to the current DOM selection.
 *
 * `formatBlock` is the one call that needs the try/catch: Chromium wants
 * `'<h2>'` and Safari rejected that form historically, so both spellings are
 * attempted. Everything else is a single `execCommand`.
 *
 * `link` and `editLink` are deliberately a no-op here: the link surfaces open
 * their dialog instead, so there is no browser-prompt fallback.
 */
export function applyInlineFormatCommand(command: InlineFormatCommand) {
  switch (command) {
    case 'code':
      wrapSelectionWithTag(
        'code',
        'px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-mono text-xs'
      );
      return;
    case 'highlight':
      wrapSelectionWithTag('mark', 'bg-amber-400/25 text-inherit px-1 rounded');
      return;
    case 'link':
    case 'editLink':
      return;
    case 'h2':
    case 'h3':
    case 'paragraph': {
      const tag = command === 'paragraph' ? 'p' : command;
      try {
        document.execCommand('formatBlock', false, `<${tag}>`);
      } catch {
        document.execCommand('formatBlock', false, tag);
      }
      return;
    }
    default: {
      const execName =
        command === 'strikethrough'
          ? 'strikeThrough'
          : command === 'bulletList'
            ? 'insertUnorderedList'
            : command === 'orderedList'
              ? 'insertOrderedList'
              : command === 'clear'
                ? 'removeFormat'
                : command;
      document.execCommand(execName, false);
    }
  }
}
