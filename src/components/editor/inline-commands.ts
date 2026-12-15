'use client';

import type { HeadingLevel, InsertableBlockType } from '@/lib/blocks';
import { editableForNode, unlinkSelection } from '@/lib/rich-text-dom';
import {
  applyInlineFormat,
  applyInlineHighlight,
  clearInlineFormat,
  isInlineTagCommand,
} from '@/lib/rich-text-format';

/**
 * The editor command vocabulary, its registry and its dispatcher.
 *
 * This is the one typed command registry for every surface that edits inline
 * text or converts a block. Inline commands own the deterministic Range
 * engine in `src/lib/rich-text-format.ts` and `src/lib/rich-text-dom.ts`;
 * block commands own the block model conversion in the surface that renders
 * the block. Keeping both in one table is what keeps a slash command from
 * drifting out of the toolbar set, and what lets the region guard refuse every
 * block id without maintaining a second list.
 *
 * Link commands are intentionally not implemented here. A dialog validates the
 * URL and preserves the selection across focus changes; a browser prompt
 * cannot, and there is deliberately no fallback to one. The link surfaces call
 * this function for inline formatting, never for `link`/`editLink`.
 */

const EDITOR_COMMAND_REGISTRY = [
  { id: 'bold', kind: 'inline' },
  { id: 'italic', kind: 'inline' },
  { id: 'underline', kind: 'inline' },
  { id: 'strikethrough', kind: 'inline' },
  { id: 'code', kind: 'inline' },
  { id: 'highlight', kind: 'inline' },
  {
    id: 'bulletList',
    kind: 'block',
    type: 'bulletList',
    shortcut: '/bullet',
    toolbar: true,
    slashOrder: 6,
  },
  {
    id: 'orderedList',
    kind: 'block',
    type: 'orderedList',
    shortcut: '/steps',
    toolbar: true,
    slashOrder: 7,
  },
  { id: 'link', kind: 'link' },
  { id: 'unlink', kind: 'inline' },
  { id: 'clear', kind: 'inline' },
  { id: 'editLink', kind: 'link' },
  {
    id: 'h2',
    kind: 'block',
    type: 'heading',
    headingLevel: 2,
    shortcut: '/h2',
    toolbar: true,
    slashOrder: 1,
  },
  {
    id: 'h3',
    kind: 'block',
    type: 'heading',
    headingLevel: 3,
    shortcut: '/h3',
    toolbar: true,
    slashOrder: 2,
  },
  {
    id: 'paragraph',
    kind: 'block',
    type: 'paragraph',
    shortcut: '/p',
    toolbar: true,
    slashOrder: 3,
  },
  { id: 'callout', kind: 'block', type: 'callout', shortcut: '/callout', slashOrder: 4 },
  { id: 'quote', kind: 'block', type: 'quote', shortcut: '/quote', slashOrder: 5 },
  // The inline toolbar already owns `code` for `<code>`; the slash block id
  // stays distinct so that command never converts the block by accident.
  { id: 'codeBlock', kind: 'block', type: 'code', shortcut: '/code', slashOrder: 8 },
  { id: 'divider', kind: 'block', type: 'divider', shortcut: '/hr', slashOrder: 9 },
] as const;

type EditorCommandEntry = (typeof EDITOR_COMMAND_REGISTRY)[number];
type InlineCommandEntry = Extract<EditorCommandEntry, { kind: 'inline' | 'link' }>;
type ToolbarBlockCommandEntry = Extract<EditorCommandEntry, { toolbar: true }>;
type BlockCommandEntry = Extract<EditorCommandEntry, { kind: 'block' }>;

export type InlineCommandId = InlineCommandEntry['id'];
export type BlockCommandId = BlockCommandEntry['id'];
export type ToolbarBlockCommandId = ToolbarBlockCommandEntry['id'];
export type InlineFormatCommand = InlineCommandId | ToolbarBlockCommandId;
export type EditorCommandId = EditorCommandEntry['id'];

/** One block command, with the metadata its surface needs to run it. */
export interface VisualSlashBlockCommand {
  id: BlockCommandId;
  type: InsertableBlockType;
  headingLevel?: HeadingLevel;
  shortcut: string;
}

function isToolbarCommand(
  command: EditorCommandEntry
): command is InlineCommandEntry | ToolbarBlockCommandEntry {
  return command.kind !== 'block' || ('toolbar' in command && command.toolbar);
}

/** The inline toolbar vocabulary in toolbar order, derived from the registry. */
export const INLINE_FORMAT_COMMANDS: readonly InlineFormatCommand[] =
  EDITOR_COMMAND_REGISTRY.filter(isToolbarCommand).map((command) => command.id);

/**
 * Every inline-only command in registry order, without block conversions.
 *
 * Each rich surface starts here and keeps only the commands it owns a control
 * for: the block toolbar and table cells use their own link control, the
 * composer lets link state decide whether Remove link is shown, and the overlay
 * swaps Insert link for Edit link when the anchor exists. No surface keeps a
 * second formatting list.
 */
export const INLINE_EDITING_COMMANDS: readonly InlineCommandId[] = EDITOR_COMMAND_REGISTRY.filter(
  (command): command is InlineCommandEntry => command.kind !== 'block'
).map((command) => command.id);

function isBlockCommandEntry(command: EditorCommandEntry): command is BlockCommandEntry {
  return command.kind === 'block';
}

function toVisualSlashBlockCommand(command: BlockCommandEntry): VisualSlashBlockCommand {
  const base = { id: command.id, type: command.type, shortcut: command.shortcut };
  return 'headingLevel' in command ? { ...base, headingLevel: command.headingLevel } : base;
}

/**
 * The slash menu's block commands in menu order, derived from the one
 * registry. Only commands the inline selection handler can apply are listed.
 */
export const VISUAL_SLASH_BLOCK_COMMANDS: readonly VisualSlashBlockCommand[] =
  EDITOR_COMMAND_REGISTRY.filter(isBlockCommandEntry)
    .sort((a, b) => a.slashOrder - b.slashOrder)
    .map(toVisualSlashBlockCommand);

const BLOCK_COMMAND_BY_ID = new Map<string, VisualSlashBlockCommand>(
  VISUAL_SLASH_BLOCK_COMMANDS.map((command): [string, VisualSlashBlockCommand] => [
    command.id,
    command,
  ])
);

const INLINE_FORMAT_COMMAND_SET = new Set<string>(INLINE_FORMAT_COMMANDS);

/** Resolve a command id to its block conversion, or null for an inline id. */
export function findBlockCommand(id: string): VisualSlashBlockCommand | null {
  return BLOCK_COMMAND_BY_ID.get(id) ?? null;
}

/** Whether this typed command id converts the block instead of inline markup. */
export function isBlockCommand(command: string): command is BlockCommandId {
  return BLOCK_COMMAND_BY_ID.has(command);
}

/** Whether a command string belongs to the toolbar's formatting vocabulary. */
export function isInlineFormatCommand(command: string): command is InlineFormatCommand {
  return INLINE_FORMAT_COMMAND_SET.has(command);
}

export interface EditorCommandRouter {
  applyInline: (command: InlineCommandId) => void;
  convertBlock: (command: BlockCommandId) => void;
}

/**
 * Route one typed command id to its owner.
 *
 * Inline ids go to the region's range engine; block ids go to the block-model
 * converter. No surface splits the registry with its own checks, and no block
 * id can fall through into inline DOM formatting.
 */
export function routeEditorCommand(command: EditorCommandId, router: EditorCommandRouter): void {
  if (isBlockCommand(command)) {
    router.convertBlock(command);
    return;
  }
  router.applyInline(command);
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
