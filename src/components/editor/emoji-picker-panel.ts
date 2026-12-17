/**
 * The portalled panel sits above every editor host layer: the row studio
 * dialog (`10021`), the composer top bar (`10030`), the composer/row sidebars
 * (`10010`) and the overlay sidebar (`9998`). A picker opened from any of them
 * must stay clickable instead of painting under its host.
 */
export const EDITOR_EMOJI_PICKER_Z_INDEX = 10040;
export const EDITOR_EMOJI_PICKER_SELECTOR = '[data-emoji-picker]';

export const EMOJI_PICKER_PANEL_WIDTH = 288;
export const EMOJI_PICKER_PANEL_ESTIMATE = 360;

/** Whether focus or a pointer event is inside the shared picker's panel. */
export function isInsideEditorEmojiPicker(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(EDITOR_EMOJI_PICKER_SELECTOR) !== null;
}
