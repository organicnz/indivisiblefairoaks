'use client';

import { Loader2, Redo2, Save, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { DocumentSaveStatus } from './DocumentSaveStatus';

type EditorActionBarPlacement = 'header' | 'footer';

interface EditorActionBarProps {
  /**
   * `header` renders the compact page-editor toolbar; `footer` renders the
   * modal footer with the status on the left and controls on the right. The
   * behavior and controls are identical in both placements.
   */
  placement?: EditorActionBarPlacement;
  dirty: boolean;
  statusSaving: boolean;
  /** A save is in flight: shows the spinner and disables the primary button. */
  saveInFlight: boolean;
  failureLabel?: string | null;
  cleanLabel: string;
  savingLabel?: string;
  hint?: ReactNode;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  historyDisabled?: boolean;
  undoAriaLabel?: string;
  redoAriaLabel?: string;
  /** Surface-specific secondary actions, placed before the primary save. */
  actions?: ReactNode;
  saveLabel: string;
  /** Optional busy label; a header save keeps its label beside the spinner. */
  saveBusyLabel?: string;
  onSave?: () => void;
  saveType?: 'button' | 'submit';
  saveDisabled?: boolean;
  saveIcon?: boolean;
}

/**
 * The shared document action bar.
 *
 * Undo/redo, the save-status readout and the primary save always travel
 * together. The content editor mounts this in its page header; the bulletin
 * mounts it as its footer. Surface actions slot between them without either
 * surface re-implementing history controls, status states or the save button.
 */
export function EditorActionBar({
  placement = 'header',
  dirty,
  statusSaving,
  saveInFlight,
  failureLabel,
  cleanLabel,
  savingLabel = 'Saving…',
  hint,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  historyDisabled = false,
  undoAriaLabel = 'Undo',
  redoAriaLabel = 'Redo',
  actions,
  saveLabel,
  saveBusyLabel = saveLabel,
  onSave,
  saveType = 'button',
  saveDisabled = saveInFlight,
  saveIcon = false,
}: EditorActionBarProps) {
  const footer = placement === 'footer';
  const historyButtonClass = footer
    ? 'inline-flex min-h-10 size-10 items-center justify-center rounded-sm border border-border text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40'
    : 'rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-30 disabled:hover:bg-transparent';
  const saveButtonClass = footer
    ? 'inline-flex min-h-10 items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-white shadow-sm transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'
    : 'inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-primary-dark focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-60';

  const history = (
    <div data-editor-history-controls="" className="flex items-center gap-1">
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo || historyDisabled}
        title="Undo (Ctrl/Cmd+Z)"
        aria-label={undoAriaLabel}
        className={historyButtonClass}
      >
        <Undo2 size={footer ? 14 : 15} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo || historyDisabled}
        title="Redo (Ctrl/Cmd+Shift+Z)"
        aria-label={redoAriaLabel}
        className={historyButtonClass}
      >
        <Redo2 size={footer ? 14 : 15} aria-hidden="true" />
      </button>
    </div>
  );

  const status = (
    <DocumentSaveStatus
      dirty={dirty}
      saving={statusSaving}
      failureLabel={failureLabel}
      cleanLabel={cleanLabel}
      savingLabel={savingLabel}
      className={footer ? 'text-[11px]' : 'text-xs'}
    />
  );

  const saveButton = (
    <button type={saveType} onClick={onSave} disabled={saveDisabled} className={saveButtonClass}>
      {saveInFlight ? (
        <Loader2 size={footer ? 14 : 15} className="animate-spin" aria-hidden="true" />
      ) : saveIcon ? (
        <Save size={15} aria-hidden="true" />
      ) : null}
      <span>{saveInFlight ? saveBusyLabel : saveLabel}</span>
    </button>
  );

  if (footer) {
    return (
      <div
        data-editor-action-bar="footer"
        className="flex shrink-0 flex-col gap-3 border-t border-border bg-surface-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
      >
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {status}
          {hint ? <span className="hidden font-mono text-[10px] sm:inline">{hint}</span> : null}
        </div>
        <div className="flex items-center justify-end gap-2">
          {history}
          {actions}
          {saveButton}
        </div>
      </div>
    );
  }

  return (
    <div data-editor-action-bar="header" className="flex flex-wrap items-center gap-2">
      {history}
      {status}
      {actions}
      {saveButton}
    </div>
  );
}
