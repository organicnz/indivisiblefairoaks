import type { SaveFailure } from './useDocumentSession';

/**
 * The shared history stack for the document toolbars and the action bar.
 *
 * Kept beside the action-bar state so the workspace shell and the action bar
 * both consume one contract without importing each other.
 */
export interface EditorWorkspaceHistory {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** Optional surface wording for the shared action-bar history buttons. */
  undoAriaLabel?: string;
  redoAriaLabel?: string;
}

/**
 * What the action bar is doing right now.
 *
 * One discriminated activity owns the status readout, the save button and the
 * history lock together, so callers cannot pass flags that disagree (for
 * example "saving" while the save button stays enabled). `saving` and
 * `working` both lock history and save; only `saving` puts the spinner on the
 * primary button. `idle.autoSaving` lets a background autosave show its
 * readout without disabling the author's manual save.
 */
export type EditorActionActivity =
  | { kind: 'idle'; autoSaving?: boolean; canSave: boolean }
  | { kind: 'saving'; statusLabel?: string; busyLabel?: string }
  | { kind: 'working'; statusLabel: string };

export interface EditorActionBarState {
  dirty: boolean;
  failureLabel?: string | null;
  activity: EditorActionActivity;
}

/** The one label for a failed write, shared by every save-status readout. */
export function saveFailureLabel(failure: SaveFailure | null): string | null {
  if (!failure) return null;
  return failure.via === 'manual' ? 'Save failed' : 'Autosave failed';
}

/**
 * Build the action-bar state from the shared fields every document surface
 * already has: dirty flag, active save failure and one activity.
 */
export function editorActionBarState({
  dirty,
  failure,
  activity,
}: {
  dirty: boolean;
  failure: SaveFailure | null;
  activity: EditorActionActivity;
}): EditorActionBarState {
  return { dirty, failureLabel: saveFailureLabel(failure), activity };
}
