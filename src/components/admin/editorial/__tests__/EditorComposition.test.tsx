// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DocumentEditorAlerts } from '@/components/admin/editorial/DocumentEditorAlerts';
import { EditorActionBar } from '@/components/admin/editorial/EditorActionBar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('shared editor composition primitives', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (ui: React.ReactElement) =>
    act(() => {
      root.render(ui);
    });

  it('renders one action bar with shared history, status and save controls', () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const onSave = vi.fn();
    render(
      <EditorActionBar
        placement="footer"
        dirty
        statusSaving={false}
        saveInFlight={false}
        cleanLabel="All changes saved"
        canUndo
        canRedo={false}
        onUndo={onUndo}
        onRedo={onRedo}
        undoAriaLabel="Undo last bulletin change"
        redoAriaLabel="Redo last undone bulletin change"
        actions={<button type="button">Cancel</button>}
        saveLabel="Save changes"
        onSave={onSave}
      />
    );

    expect(container.querySelector('[data-editor-action-bar="footer"]')).not.toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toContain('Unsaved changes');

    const undo = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Undo last bulletin change"]'
    );
    const redo = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Redo last undone bulletin change"]'
    );
    expect(undo?.disabled).toBe(false);
    expect(redo?.disabled).toBe(true);
    expect(container.textContent).toContain('Cancel');

    act(() => undo?.click());
    expect(onUndo).toHaveBeenCalledTimes(1);

    const save = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Save changes'
    );
    act(() => save?.click());
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('shows the save spinner and busy label through the same action bar', () => {
    render(
      <EditorActionBar
        dirty
        statusSaving
        saveInFlight
        savingLabel="Saving bulletin…"
        cleanLabel="All changes saved"
        canUndo={false}
        canRedo={false}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        saveLabel="Save changes"
        saveBusyLabel="Saving…"
        onSave={vi.fn()}
      />
    );

    expect(container.querySelector('[role="status"]')?.textContent).toContain('Saving bulletin…');
    const save = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Saving…'
    ) as HTMLButtonElement | undefined;
    expect(save?.disabled).toBe(true);
    expect(save?.querySelector('.animate-spin')).not.toBeNull();
  });

  it('keeps error, recovery and retry alerts in one shared stack without duplicates', () => {
    const onRetrySave = vi.fn();
    render(
      <DocumentEditorAlerts
        error="Use a full http:// or https:// link."
        recovered={null}
        activeSaveFailure={null}
        saving={false}
        onDiscardRecovery={vi.fn()}
        onAcceptRecovery={vi.fn()}
        onRetrySave={onRetrySave}
      />
    );
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      'Use a full http:// or https:// link.'
    );

    // A manual save failure sets both error and activeSaveFailure; the richer
    // failed-write banner is the single alert the author sees.
    render(
      <DocumentEditorAlerts
        error="Use a full http:// or https:// link."
        recovered={null}
        activeSaveFailure={{
          snapshot: 's',
          message: 'slug is already taken',
          via: 'manual',
        }}
        saving={false}
        onDiscardRecovery={vi.fn()}
        onAcceptRecovery={vi.fn()}
        onRetrySave={onRetrySave}
      />
    );

    const alerts = [...container.querySelectorAll('[role="alert"]')];
    expect(alerts).toHaveLength(1);
    expect(alerts[0]?.textContent).toContain('Save failed: slug is already taken');

    const retry = [...container.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Try again'
    );
    act(() => retry?.click());
    expect(onRetrySave).toHaveBeenCalledTimes(1);
  });
});
