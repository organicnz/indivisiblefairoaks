'use client';

import type { HeadingLevel, InsertableBlockType } from '@/lib/blocks';
import { editableForNode, unlinkSelection } from '@/lib/rich-text-dom';
import {
  applyInlineFormat,
  applyInlineHighlight,
  clearInlineFormat,
  type InlineSelectionCommand,
  isInlineTagCommand,
  type SelectionFormat,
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
 * Each command's `capability` states which inline surfaces may render it, how
 * link/unlink/editLink are owned on those surfaces, whether it is a toggle
 * whose pressed state comes from the selection, and its accessible label in
 * each state. The block toolbar, the overlay context zone, the composer and
 * table cells all derive their command lists and pressed state from this
 * metadata; no surface keeps a formatting or link filter of its own.
 *
 * Link commands are intentionally not implemented here. A dialog validates the
 * URL and preserves the selection across focus changes; a browser prompt
 * cannot, and there is deliberately no fallback to one. The link surfaces call
 * this function for inline formatting, never for `link`/`editLink`.
 */

/** The inline editing surfaces that can expose commands. */
export const INLINE_SURFACES = ['block', 'overlay', 'composer', 'table'] as const;

export type InlineSurface = (typeof INLINE_SURFACES)[number];

/**
 * How a surface exposes a command:
 *
 * - `toolbar`: the shared formatting toolbar renders a button.
 * - `toolbar-when-linked`: the shared toolbar renders it only while the
 *   selection is inside an anchor (Remove link).
 * - `surface-control`: the surface renders its own dedicated control, such as
 *   the block editor's link button that opens the shared block link dialog.
 * - `alias`: the action is the active state/label of another command, so no
 *   second button is rendered (Edit link is the active Insert link button).
 * - `never`: the surface does not offer the command.
 */
export type InlineSurfacePlacement =
  | 'toolbar'
  | 'toolbar-when-linked'
  | 'surface-control'
  | 'alias'
  | 'never';

/** Which control owns link-family behavior on a surface. */
export type LinkControlOwner = 'block-dialog' | 'dialog' | 'range';

export interface InlineCommandCapability {
  /** Whether selection format can mark this command pressed. */
  toggle: boolean;
  /** Accessible label while the selection does not carry the command. */
  label: string;
  /**
   * The command whose active state and active label this command names. An
   * alias is never rendered as a second button; editing an existing link is
   * the active label of the link toggle/dialog control.
   */
  aliasOf?: string;
  /** Which control owns link/unlink/editLink on each surface. */
  linkOwner?: Readonly<Partial<Record<InlineSurface, LinkControlOwner>>>;
  /** How each surface may expose this command. */
  surfaces: Readonly<Record<InlineSurface, InlineSurfacePlacement>>;
}

const TOOLBAR_ON_EVERY_SURFACE = {
  block: 'toolbar',
  overlay: 'toolbar',
  composer: 'toolbar',
  table: 'toolbar',
} as const;

const OVERLAY_ONLY = {
  block: 'never',
  overlay: 'toolbar',
  composer: 'never',
  table: 'never',
} as const;

const NEVER_ON_ANY_SURFACE = {
  block: 'never',
  overlay: 'never',
  composer: 'never',
  table: 'never',
} as const;

const LINK_COMMAND_OWNERS = {
  block: 'block-dialog',
  overlay: 'dialog',
  composer: 'dialog',
  table: 'dialog',
} as const;

const UNLINK_COMMAND_OWNERS = {
  block: 'block-dialog',
  overlay: 'range',
  composer: 'range',
  table: 'range',
} as const;

const EDITOR_COMMAND_REGISTRY = [
  {
    id: 'bold',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Bold',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'italic',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Italic',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'underline',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Underline',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'strikethrough',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Strikethrough',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'code',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Inline Code',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'highlight',
    kind: 'inline',
    capability: {
      toggle: true,
      label: 'Highlight',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'bulletList',
    kind: 'block',
    type: 'bulletList',
    shortcut: '/bullet',
    toolbar: true,
    slashOrder: 6,
    capability: {
      toggle: false,
      label: 'Bullet list',
      surfaces: OVERLAY_ONLY,
    },
  },
  {
    id: 'orderedList',
    kind: 'block',
    type: 'orderedList',
    shortcut: '/steps',
    toolbar: true,
    slashOrder: 7,
    capability: {
      toggle: false,
      label: 'Numbered list',
      surfaces: OVERLAY_ONLY,
    },
  },
  {
    id: 'link',
    kind: 'link',
    capability: {
      toggle: true,
      label: 'Insert link',
      linkOwner: LINK_COMMAND_OWNERS,
      surfaces: {
        block: 'surface-control',
        overlay: 'toolbar',
        composer: 'toolbar',
        table: 'toolbar',
      },
    },
  },
  {
    id: 'unlink',
    kind: 'inline',
    capability: {
      toggle: false,
      label: 'Remove link',
      linkOwner: UNLINK_COMMAND_OWNERS,
      surfaces: {
        block: 'surface-control',
        overlay: 'toolbar-when-linked',
        composer: 'toolbar-when-linked',
        table: 'toolbar-when-linked',
      },
    },
  },
  {
    id: 'clear',
    kind: 'inline',
    capability: {
      toggle: false,
      label: 'Clear formatting',
      surfaces: TOOLBAR_ON_EVERY_SURFACE,
    },
  },
  {
    id: 'editLink',
    kind: 'link',
    capability: {
      toggle: false,
      label: 'Edit link',
      aliasOf: 'link',
      surfaces: {
        block: 'alias',
        overlay: 'alias',
        composer: 'alias',
        table: 'alias',
      },
    },
  },
  {
    id: 'h2',
    kind: 'block',
    type: 'heading',
    headingLevel: 2,
    shortcut: '/h2',
    toolbar: true,
    slashOrder: 1,
    capability: {
      toggle: false,
      label: 'Heading 2',
      surfaces: OVERLAY_ONLY,
    },
  },
  {
    id: 'h3',
    kind: 'block',
    type: 'heading',
    headingLevel: 3,
    shortcut: '/h3',
    toolbar: true,
    slashOrder: 2,
    capability: {
      toggle: false,
      label: 'Heading 3',
      surfaces: OVERLAY_ONLY,
    },
  },
  {
    id: 'paragraph',
    kind: 'block',
    type: 'paragraph',
    shortcut: '/p',
    toolbar: true,
    slashOrder: 3,
    capability: {
      toggle: false,
      label: 'Paragraph',
      surfaces: OVERLAY_ONLY,
    },
  },
  {
    id: 'callout',
    kind: 'block',
    type: 'callout',
    shortcut: '/callout',
    slashOrder: 4,
    capability: {
      toggle: false,
      label: 'Callout',
      surfaces: NEVER_ON_ANY_SURFACE,
    },
  },
  {
    id: 'quote',
    kind: 'block',
    type: 'quote',
    shortcut: '/quote',
    slashOrder: 5,
    capability: {
      toggle: false,
      label: 'Quote',
      surfaces: NEVER_ON_ANY_SURFACE,
    },
  },
  // The inline toolbar already owns `code` for `<code>`; the slash block id
  // stays distinct so that command never converts the block by accident.
  {
    id: 'codeBlock',
    kind: 'block',
    type: 'code',
    shortcut: '/code',
    slashOrder: 8,
    capability: {
      toggle: false,
      label: 'Code block',
      surfaces: NEVER_ON_ANY_SURFACE,
    },
  },
  {
    id: 'divider',
    kind: 'block',
    type: 'divider',
    shortcut: '/hr',
    slashOrder: 9,
    capability: {
      toggle: false,
      label: 'Divider',
      surfaces: NEVER_ON_ANY_SURFACE,
    },
  },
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

const COMMAND_CAPABILITY_BY_ID = new Map<EditorCommandId, InlineCommandCapability>(
  EDITOR_COMMAND_REGISTRY.map((entry): [EditorCommandId, InlineCommandCapability] => [
    entry.id,
    entry.capability,
  ])
);

const COMMAND_KIND_BY_ID = new Map<EditorCommandId, EditorCommandEntry['kind']>(
  EDITOR_COMMAND_REGISTRY.map((entry): [EditorCommandId, EditorCommandEntry['kind']] => [
    entry.id,
    entry.kind,
  ])
);

const ACTIVE_ALIAS_LABEL_BY_COMMAND = new Map<string, string>();
for (const entry of EDITOR_COMMAND_REGISTRY) {
  const capability: InlineCommandCapability = entry.capability;
  if (capability.aliasOf) {
    ACTIVE_ALIAS_LABEL_BY_COMMAND.set(capability.aliasOf, capability.label);
  }
}

/** Per-command surface, link-ownership and pressed-state metadata. */
export function getInlineCommandCapability(command: EditorCommandId): InlineCommandCapability {
  const capability = COMMAND_CAPABILITY_BY_ID.get(command);
  if (!capability) {
    throw new Error(`Unknown inline command: ${command}`);
  }
  return capability;
}

/** Whether the command exposes a pressed state in the toolbar. */
export function inlineCommandIsToggle(command: InlineFormatCommand): boolean {
  return getInlineCommandCapability(command).toggle;
}

/**
 * Whether a link dialog owns this command instead of the Range engine.
 *
 * The command kind is registry metadata; `link` and its `editLink` alias share
 * the `link` kind, while `unlink` is an inline Range command owned by the
 * toolbar or the block dialog.
 */
export function isInlineLinkDialogCommand(command: InlineFormatCommand): boolean {
  return COMMAND_KIND_BY_ID.get(command) === 'link';
}

/** How a surface may expose a command, straight from capability metadata. */
export function inlineCommandSurfacePlacement(
  surface: InlineSurface,
  command: InlineFormatCommand
): InlineSurfacePlacement {
  return getInlineCommandCapability(command).surfaces[surface];
}

/**
 * Which control owns a link-family command on a surface.
 *
 * An alias (for example `editLink` for `link`) inherits the owner of the
 * command it names, so changing the registry's ownership changes the routing
 * of both the primary command and its active alias.
 */
export function inlineLinkCommandOwner(
  surface: InlineSurface,
  command: InlineFormatCommand
): LinkControlOwner | null {
  const capability = getInlineCommandCapability(command);
  const ownerSource = capability.aliasOf
    ? getInlineCommandCapability(capability.aliasOf as EditorCommandId)
    : capability;
  return ownerSource.linkOwner?.[surface] ?? null;
}

/** Accessible label for the current active/inactive state of a command. */
export function inlineCommandLabel(command: InlineFormatCommand, active = false): string {
  const capability = getInlineCommandCapability(command);
  if (active) {
    const activeAliasLabel = ACTIVE_ALIAS_LABEL_BY_COMMAND.get(command);
    if (activeAliasLabel) return activeAliasLabel;
  }
  return capability.label;
}

/**
 * Commands a surface may render in its shared toolbar for the current
 * selection. Link-family placements are decided here, never in a surface:
 * block exposes its link control itself, dialog surfaces show Remove link
 * only when the selection is linked, and Edit link is an alias of the active
 * link toggle rather than a second button.
 */
export function inlineCommandsForSurface(
  surface: InlineSurface,
  format?: SelectionFormat
): readonly InlineFormatCommand[] {
  const linked = Boolean(format?.link);
  return EDITOR_COMMAND_REGISTRY.filter((entry) => {
    const placement: InlineSurfacePlacement = entry.capability.surfaces[surface];
    if (placement === 'toolbar') return true;
    if (placement === 'toolbar-when-linked') return linked;
    return false;
  }).map((entry) => entry.id as InlineFormatCommand);
}

/**
 * Toggleable commands that are active for this selection on a surface.
 *
 * Every surface derives this from the same `SelectionFormat`, so two surfaces
 * cannot disagree about the same selection. Inline marks and highlight come
 * from `format.commands`; link comes from `format.link` and is only claimed
 * where the surface actually exposes a link toggle (the shared toolbar or the
 * block editor's dedicated link control).
 */
export function activeInlineCommandsForSurface(
  surface: InlineSurface,
  format?: SelectionFormat
): readonly InlineFormatCommand[] {
  if (!format) return [];
  return EDITOR_COMMAND_REGISTRY.filter((entry) => {
    const capability: InlineCommandCapability = entry.capability;
    if (!capability.toggle) return false;
    const placement: InlineSurfacePlacement = inlineCommandSurfacePlacement(
      surface,
      entry.id as InlineFormatCommand
    );
    const exposesToggle =
      placement === 'toolbar' ||
      placement === 'toolbar-when-linked' ||
      placement === 'surface-control';
    if (!exposesToggle) return false;
    if (entry.id === 'link') return format.link;
    return format.commands.includes(entry.id as InlineSelectionCommand);
  }).map((entry) => entry.id as InlineFormatCommand);
}

/** One call for a surface's available and pressed command sets. */
export function inlineSurfaceState(
  surface: InlineSurface,
  format?: SelectionFormat
): {
  commands: readonly InlineFormatCommand[];
  activeCommands: readonly InlineFormatCommand[];
} {
  return {
    commands: inlineCommandsForSurface(surface, format),
    activeCommands: activeInlineCommandsForSurface(surface, format),
  };
}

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

const INLINE_FORMAT_COMMAND_SET = new Set<string>(
  EDITOR_COMMAND_REGISTRY.filter(
    (command) => command.kind !== 'block' || ('toolbar' in command && command.toolbar)
  ).map((command) => command.id)
);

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
