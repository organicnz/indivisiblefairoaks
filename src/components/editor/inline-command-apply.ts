'use client';

import { editableForNode, unlinkSelection } from '@/lib/rich-text-dom';
import {
  applyInlineFormat,
  applyInlineHighlight,
  clearInlineFormat,
  isInlineTagCommand,
} from '@/lib/rich-text-format';
import { isBlockCommand, isInlineLinkDialogCommand } from './inline-command-capabilities';
import type { InlineFormatCommand } from './inline-command-registry';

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
  if (isInlineLinkDialogCommand(command)) return false;
  if (isBlockCommand(command)) return false;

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
