/**
 * DOM event names shared by the rich editor surfaces.
 *
 * The inline region mutates the editable DOM and announces `input` so every
 * surface's DOM-to-model bridge picks the change up. A programmatic mutation
 * (format command, emoji insertion, link apply) also announces its history
 * intent first: it is a discrete action, not part of a typing burst. The block
 * editor listens for that event and turns the next input into its own undo
 * step; other surfaces may ignore it.
 */

export const EDITOR_PROGRAMMATIC_EDIT_EVENT = 'editor:programmatic-edit';

/**
 * Fired by the shared history hook before it walks or replaces a snapshot.
 * A surface with debounced DOM edits (the block editor) listens to cancel or
 * flush them first, so a late timer cannot write over an undo or a recovery.
 * Cancelling this event stops an undo because the pending edit was itself the
 * step that undo just removed.
 */
export const EDITOR_HISTORY_PREPARE_EVENT = 'editor:history-prepare';

export type EditorHistoryPrepareAction = 'undo' | 'redo' | 'restore';

/**
 * Fired when the shared emoji picker opens. Opening a picker is the last
 * moment before an insertion, and it is a separate user event from choosing an
 * emoji — a debounced typing bridge flushes there so the earlier burst is its
 * own history step before the emoji becomes the next one.
 */
export const EDITOR_EMOJI_PICKER_OPEN_EVENT = 'editor:emoji-picker-open';

export interface EditorProgrammaticEditDetail {
  /** Undo grouping key; null means this mutation is its own step. */
  intent: string | null;
}

export function announceEditorProgrammaticEdit(
  target: EventTarget,
  intent: string | null = null
): void {
  target.dispatchEvent(
    new CustomEvent<EditorProgrammaticEditDetail>(EDITOR_PROGRAMMATIC_EDIT_EVENT, {
      bubbles: true,
      detail: { intent },
    })
  );
}

export function announceEditorEmojiPickerOpen(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new Event(EDITOR_EMOJI_PICKER_OPEN_EVENT));
}

/** Notify pending-edit holders before a history action; false when consumed. */
export function announceEditorHistoryPrepare(action: EditorHistoryPrepareAction): boolean {
  if (typeof window === 'undefined') return true;
  return window.dispatchEvent(
    new CustomEvent<{ action: EditorHistoryPrepareAction }>(EDITOR_HISTORY_PREPARE_EVENT, {
      detail: { action },
      cancelable: true,
    })
  );
}
