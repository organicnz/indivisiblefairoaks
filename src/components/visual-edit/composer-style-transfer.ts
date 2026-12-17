import type { Dispatch, SetStateAction } from 'react';
import { toast } from 'sonner';
import type { VisualComposerStyles } from '@/types/unified';
import { DEFAULT_VC_STYLES, getStylesClipboard, setStylesClipboard } from './composer/constants';

/**
 * Block-style transfer actions for the visual composer inspector.
 *
 * Owns copying the active draft to the shared styles clipboard and marking the
 * inspector as having a copy (`onCopiedChange(true)`), pasting the copied
 * snapshot into the draft or reporting an empty clipboard, and resetting the
 * design to `DEFAULT_VC_STYLES` while preserving the block's anchor id. It
 * emits the exact success/error toast copy for those three actions.
 *
 * Does not own clipboard storage or its shallow snapshot rule
 * (`getStylesClipboard`/`setStylesClipboard` in `composer/constants.ts`), the
 * style shape or defaults, immutable merge helpers (`composer/style-updates.ts`),
 * React state or undo history (`useComposerDraftSession`), preset apply, block
 * JSON copy/paste, save/apply, the inspector's markup/button state, design JSON
 * exchange (`composer-design-json.ts`), persistence, authorization, routes or
 * navigation.
 */
export function copyComposerStyles(
  styles: VisualComposerStyles,
  onCopiedChange: (hasCopiedStyles: boolean) => void
): void {
  setStylesClipboard({ ...styles });
  onCopiedChange(true);
  toast.success('Block styles copied to clipboard');
}

export function pasteComposerStyles(
  updateStyles: Dispatch<SetStateAction<VisualComposerStyles>>
): void {
  const clipboard = getStylesClipboard();
  if (!clipboard) {
    toast.error('Clipboard is empty. Copy styles from a block first.');
    return;
  }
  updateStyles({ ...clipboard });
  toast.success('Styles pasted to active block');
}

export function resetComposerStyles(
  updateStyles: Dispatch<SetStateAction<VisualComposerStyles>>
): void {
  /*
   * Reset the design, not the block's identity. `DEFAULT_VC_STYLES` has an
   * empty anchor id, so applying it wholesale would delete an in-page link
   * target that the Code tab owns and this action does not claim to.
   */
  updateStyles((previous) => ({
    ...DEFAULT_VC_STYLES,
    anchorId: previous.anchorId,
  }));
  toast.success('Design reset — anchor id kept');
}
