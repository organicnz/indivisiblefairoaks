import type { InlineSelectionCommand, SelectionFormat } from '@/lib/rich-text-format';
import {
  type BlockCommandEntry,
  type BlockCommandId,
  EDITOR_COMMAND_REGISTRY,
  type EditorCommandEntry,
  type EditorCommandId,
  type InlineCommandId,
  type InlineFormatCommand,
  type VisualSlashBlockCommand,
} from './inline-command-registry';
import type {
  InlineCommandCapability,
  InlineSurface,
  InlineSurfacePlacement,
  LinkControlOwner,
} from './inline-command-types';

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
