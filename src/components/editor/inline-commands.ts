'use client';

import { visualSlashBlockCommand } from '@/lib/blocks';
import { editableForNode, unlinkSelection } from '@/lib/rich-text-dom';
import {
  applyInlineFormat,
  applyInlineHighlight,
  clearInlineFormat,
  isInlineTagCommand,
} from '@/lib/rich-text-format';

/**
 * The inline formatting vocabulary and its command dispatcher.
 *
 * This used to live beside the visual editor's toolbar, which made the editor
 * family depend on a visual-surface component for its command semantics. It is
 * the other half of `Editor.InlineRegion`: the region owns which editable and
 * range a command applies to, and this module owns what the command does.
 *
 * Every inline command is deterministic Range work through
 * `src/lib/rich-text-format.ts` and `src/lib/rich-text-dom.ts`. Commands that
 * change a block's type are refused here: the surface that owns the block
 * converts its model instead.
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

/** Whether a command string belongs to the inline formatting vocabulary. */
export function isInlineFormatCommand(command: string): command is InlineFormatCommand {
  return (INLINE_FORMAT_COMMANDS as readonly string[]).includes(command);
}

/**
 * Whether this command changes a block's type rather than inline markup.
 *
 * The slash block command table in `lib/blocks` is the one registry: the
 * region refuses every id it owns so a surface cannot accidentally mutate
 * live DOM instead of converting the block model.
 */
export function isBlockFormatCommand(command: string): boolean {
  return visualSlashBlockCommand(command) !== null;
}

/** The editable the command targets when no explicit editor was supplied. */
function commandEditable(editor: HTMLElement | null): HTMLElement | null {
  if (editor) return editor;
  const selection = window.getSelection();
  const node = selection?.anchorNode ?? null;
  return node ? editableForNode(node) : null;
}

/**
 * Apply a non-block inline command to an editable's current selection.
 *
 * Returns true only when the DOM changed, so the region can dispatch an `input`
 * event for the surfaces that serialize the live DOM. Block commands and link
 * commands return false: their owners are the block model and the link dialog.
 */
export function applyInlineFormatCommand(
  command: InlineFormatCommand,
  editor: HTMLElement | null = null
): boolean {
  if (command === 'link' || command === 'editLink') return false;
  if (isBlockFormatCommand(command)) return false;

  const target = commandEditable(editor);
  if (!target) return false;

  if (isInlineTagCommand(command)) {
    applyInlineFormat(target, command);
    return true;
  }
  if (command === 'highlight') return applyInlineHighlight(target);
  if (command === 'clear') return clearInlineFormat(target);
  if (command === 'unlink') return unlinkSelection(target);
  return false;
}
