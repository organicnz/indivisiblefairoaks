'use client';

/**
 * Public barrel for the editor command vocabulary.
 *
 * The registry lives in `inline-command-registry.ts`, its derived queries and
 * router in `inline-command-capabilities.ts`, and the DOM apply engine in
 * `inline-command-apply.ts`. Surfaces and tests keep importing this stable
 * entry point.
 */

export { applyInlineFormatCommand } from './inline-command-apply';
export type { EditorCommandRouter } from './inline-command-capabilities';
export {
  activeInlineCommandsForSurface,
  findBlockCommand,
  getInlineCommandCapability,
  inlineCommandIsToggle,
  inlineCommandLabel,
  inlineCommandSurfacePlacement,
  inlineCommandsForSurface,
  inlineLinkCommandOwner,
  inlineSurfaceState,
  isBlockCommand,
  isInlineFormatCommand,
  isInlineLinkDialogCommand,
  routeEditorCommand,
  VISUAL_SLASH_BLOCK_COMMANDS,
} from './inline-command-capabilities';
export type {
  BlockCommandId,
  EditorCommandId,
  InlineCommandId,
  InlineFormatCommand,
  ToolbarBlockCommandId,
  VisualSlashBlockCommand,
} from './inline-command-registry';
export type {
  InlineCommandCapability,
  InlineSurface,
  InlineSurfacePlacement,
  LinkControlOwner,
} from './inline-command-types';
export { INLINE_SURFACES } from './inline-command-types';
