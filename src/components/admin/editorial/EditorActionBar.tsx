'use client';

import { Loader2, Redo2, Save, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { DocumentSaveStatus } from './DocumentSaveStatus';
import type { EditorActionBarState, EditorWorkspaceHistory } from './editor-action-state';

type EditorActionBarPlacement = 'header' | 'footer';

export interface EditorActionBarProps {
  /** `header` is the page-editor toolbar; `footer` is the modal footer. */
  placement: EditorActionBarPlacement;
  state: EditorActionBarState;
  cleanLabel: string;
  hint?: ReactNode;
  /** Shared undo/redo stack; the same object feeds `EditorWorkspace`. */
  history: EditorWorkspaceHistory;
  /** Surface-specific secondary actions, placed before the primary save. */
  actions?: ReactNode;
  save: {
    label: string;
    onSave?: () => void;
    type?: 'button' | 'submit';
    icon?: boolean;
  };
}

function HistoryControls({
  history,
  disabled,
  footer,
}: {
  history: EditorWorkspaceHistory;
  disabled: boolean;
  footer: boolean;
}) {
  const buttonClass = footer
    ? 'inline-flex min-h-10 size-10 items-center justify-center rounded-sm border border-border text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40'
    : 'rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-30 disabled:hover:bg-transparent';

  return (
    <div data-editor-history-controls="" className="flex items-center gap-1">
      <button
        type="button"
        onClick={history.onUndo}
        disabled={!history.canUndo || disabled}
        title="Undo (Ctrl/Cmd+Z)"
        aria-label={history.undoAriaLabel ?? 'Undo'}
        className={buttonClass}
      >
        <Undo2 size={footer ? 14 : 15} aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={history.onRedo}
        disabled={!history.canRedo || disabled}
        title="Redo (Ctrl/Cmd+Shift+Z)"
        aria-label={history.redoAriaLabel ?? 'Redo'}
        className={buttonClass}
      >
        <Redo2 size={footer ? 14 : 15} aria-hidden="true" />
      </button>
    </div>
  );
}

function SaveControl({
  save,
  busy,
  busyLabel,
  disabled,
  footer,
}: {
  save: EditorActionBarProps['save'];
  busy: boolean;
  busyLabel: string;
  disabled: boolean;
  footer: boolean;
}) {
  const buttonClass = footer
    ? 'inline-flex min-h-10 items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-white shadow-sm transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50'
    : 'inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-primary-dark focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:opacity-60';

  return (
    <button
      type={save.type ?? 'button'}
      onClick={save.onSave}
      disabled={disabled}
      className={buttonClass}
    >
      {busy ? (
        <Loader2 size={footer ? 14 : 15} className="animate-spin" aria-hidden="true" />
      ) : save.icon ? (
        <Save size={15} aria-hidden="true" />
      ) : null}
      <span>{busyLabel}</span>
    </button>
  );
}

/**
 * The shared document action bar.
 *
 * Undo/redo, the save-status readout and the primary save always travel
 * together. The content editor mounts this in its page header; the bulletin
 * mounts it as its footer. Surface actions and the shared preview trigger slot
 * into the actions slot; neither surface re-implements history controls, status
 * states or the save button.
 */
export function EditorActionBar({
  placement,
  state,
  cleanLabel,
  hint,
  history,
  actions,
  save,
}: EditorActionBarProps) {
  const footer = placement === 'footer';
  const activity = state.activity;
  const busy = activity.kind !== 'idle';
  const savingReadout =
    activity.kind === 'saving' ||
    activity.kind === 'working' ||
    (activity.kind === 'idle' && activity.autoSaving === true);
  const savingReadoutLabel =
    activity.kind === 'saving'
      ? (activity.statusLabel ?? 'Saving…')
      : activity.kind === 'working'
        ? activity.statusLabel
        : 'Saving…';
  const saveBusy = activity.kind === 'saving';
  const saveBusyLabel =
    activity.kind === 'saving' ? (activity.busyLabel ?? save.label) : save.label;
  const saveLocked = activity.kind !== 'idle' || !activity.canSave;

  const status = (
    <DocumentSaveStatus
      dirty={state.dirty}
      saving={savingReadout}
      failureLabel={state.failureLabel}
      cleanLabel={cleanLabel}
      savingLabel={savingReadoutLabel}
      className={footer ? 'text-[11px]' : 'text-xs'}
    />
  );

  if (footer) {
    return (
      <div
        data-editor-action-bar="footer"
        data-editor-action-activity={activity.kind}
        className="flex shrink-0 flex-col gap-3 border-t border-border bg-surface-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
      >
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          {status}
          {hint ? <span className="hidden font-mono text-[10px] sm:inline">{hint}</span> : null}
        </div>
        <div className="flex items-center justify-end gap-2">
          <HistoryControls history={history} disabled={busy} footer />
          {actions}
          <SaveControl
            save={save}
            busy={saveBusy}
            busyLabel={saveBusyLabel}
            disabled={saveLocked}
            footer
          />
        </div>
      </div>
    );
  }

  return (
    <div
      data-editor-action-bar="header"
      data-editor-action-activity={activity.kind}
      className="flex flex-wrap items-center gap-2"
    >
      <HistoryControls history={history} disabled={busy} footer={false} />
      {status}
      {actions}
      <SaveControl
        save={save}
        busy={saveBusy}
        busyLabel={saveBusyLabel}
        disabled={saveLocked}
        footer={false}
      />
    </div>
  );
}
