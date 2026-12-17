/**
 * The inline editing surface vocabulary and per-command capability metadata.
 *
 * Every editing surface (block toolbar, overlay context zone, composer and
 * table cells) reads these types when it derives its command list, pressed
 * state and link ownership from the one registry.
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
