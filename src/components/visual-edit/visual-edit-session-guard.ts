/**
 * The one owner of open visual-edit session refusal rules and copy.
 *
 * This module owns the open-session precedence (inline text edit, image edit,
 * composer draft) and every sentence the editor shows when one of those
 * sessions blocks an action, including named compatibility copy for flows that
 * do not use the default template. It is pure: callers decide whether a
 * blocker becomes a toast, a disabled title or a return value, and callers keep
 * their own action effects.
 *
 * It does not own document-read or unsaveable-document refusals, dirty-state
 * confirmations, composer close requests or the flows that dismiss a session.
 */

export interface VisualEditSessionState {
  inlineEditOpen?: boolean;
  imageEditOpen?: boolean;
  composerOpen?: boolean;
}

export interface VisualEditSessionBlockerOptions {
  /**
   * Toasts end with a period; disabled/title descriptions do not. The default
   * is true so every default refusal message stays a complete sentence.
   */
  trailingPeriod?: boolean;
  /**
   * Explicit compatibility copy for the composer blocker only. Inline and
   * image blockers still use the default template. Pass the exact sentence
   * (including punctuation) from `VISUAL_COMPOSER_REFUSALS`.
   */
  composerMessage?: string;
}

/**
 * Named composer refusal copy for flows whose wording is not the default
 * "Close the composer before ..." sentence. They stay in this module so no
 * hook or overlay component owns its own refusal copy.
 */
export const VISUAL_COMPOSER_REFUSALS = {
  replaceDraft: 'Close the composer before reloading or replacing the document.',
  changePageImage:
    "Close the composer to change the page image. Use the image inspector's Library button for a block.",
  selectBlock: 'Close the composer to select a different block — it owns the open draft.',
  moveBlocksTitle: 'Close the composer to move blocks',
  changeSelectionTitle: 'Close the composer to change the block selection',
} as const;

/**
 * Describe the session that must be closed before `action` can run.
 *
 * `action` is the gerund clause after "before" (for example,
 * "saving page settings"). Precedence is inline edit, then image edit, then
 * composer draft, because that is the order the text on screen must be
 * settled in.
 */
export function visualEditSessionBlocker(
  state: VisualEditSessionState,
  action: string,
  { trailingPeriod = true, composerMessage }: VisualEditSessionBlockerOptions = {}
): string | null {
  const period = trailingPeriod ? '.' : '';
  if (state.inlineEditOpen) {
    return `Save or cancel the inline text edit before ${action}${period}`;
  }
  if (state.imageEditOpen) {
    return `Save or cancel the image edit before ${action}${period}`;
  }
  if (state.composerOpen) {
    return composerMessage ?? `Close the composer before ${action}${period}`;
  }
  return null;
}
