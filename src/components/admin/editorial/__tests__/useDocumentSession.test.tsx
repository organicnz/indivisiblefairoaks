// @vitest-environment jsdom-same-realm
'use client';

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EDITOR_AUTOSAVE_DELAY_MS,
  useAutosave,
  useDocumentSession,
} from '@/components/admin/editorial/useDocumentSession';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function SessionProbe({
  warnBeforeUnload = true,
  onValidatedSave,
}: {
  warnBeforeUnload?: boolean;
  onValidatedSave?: () => void;
}) {
  const [document, setDocument] = useState('A');
  const session = useDocumentSession({ document, warnBeforeUnload });
  const [deferred, setDeferred] = useState<{
    resolve: (value: { ok: true; value: null; savedDocument: string }) => void;
  } | null>(null);

  return (
    <div>
      <span data-testid="dirty">{String(session.dirty)}</span>
      <span data-testid="saving">{String(session.saving)}</span>
      <span data-testid="state">{session.saveState}</span>
      <span data-testid="error">{session.error ?? ''}</span>
      <span data-testid="failure">{session.activeSaveFailure?.via ?? ''}</span>
      <span data-testid="initial">{session.initialSnapshot}</span>
      <button type="button" onClick={() => setDocument((value) => (value === 'A' ? 'B' : 'C'))}>
        edit
      </button>
      <button type="button" onClick={() => session.markSaved(document)}>
        mark
      </button>
      <button type="button" onClick={() => session.resetBaseline(document)}>
        reset
      </button>
      <button
        type="button"
        onClick={() =>
          void session.runSave({
            via: 'manual',
            document,
            describeError: () => 'offline',
            save: async () => ({ ok: true, value: null, savedDocument: document }),
          })
        }
      >
        save
      </button>
      <button
        type="button"
        onClick={() =>
          void session.runSave({
            via: 'manual',
            document,
            describeError: () => 'offline',
            save: async () => ({ ok: false, error: 'refused' }),
          })
        }
      >
        refuse
      </button>
      <button
        type="button"
        onClick={() =>
          void session.runSave({
            via: 'autosave',
            document,
            describeError: () => 'offline',
            save: async () => ({ ok: false, error: 'refused' }),
          })
        }
      >
        auto-refuse
      </button>
      <button
        type="button"
        onClick={() =>
          void session.runSave({
            via: 'manual',
            document,
            validate: () => 'not ready',
            describeError: () => 'offline',
            save: async () => {
              onValidatedSave?.();
              return { ok: true, value: null, savedDocument: document };
            },
          })
        }
      >
        validate-refuse
      </button>
      <button
        type="button"
        onClick={() =>
          void session.runSave({
            via: 'manual',
            document,
            describeError: () => 'offline',
            save: () =>
              new Promise<{ ok: true; value: null; savedDocument: string }>((resolve) =>
                setDeferred({ resolve })
              ),
          })
        }
      >
        pending
      </button>
      <button
        type="button"
        onClick={() => deferred?.resolve({ ok: true, value: null, savedDocument: 'B' })}
      >
        resolve
      </button>
    </div>
  );
}

function AutosaveProbe({ onSave }: { onSave: () => void }) {
  const [snapshot, setSnapshot] = useState('A');
  const [revision, setRevision] = useState(0);
  useAutosave({
    enabled: true,
    delayMs: EDITOR_AUTOSAVE_DELAY_MS,
    snapshot,
    revision,
    onSave,
  });
  return (
    <button
      type="button"
      onClick={() => {
        setSnapshot((value) => `${value}!`);
        setRevision((value) => value + 1);
      }}
    >
      edit
    </button>
  );
}

describe('useDocumentSession', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<SessionProbe />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  const click = (label: string) =>
    act(() => {
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === label)
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

  const text = (testId: string) =>
    container.querySelector(`[data-testid="${testId}"]`)?.textContent ?? '';

  it('owns the mount snapshot and derives dirty from it', () => {
    expect(text('initial')).toBe('"A"');
    expect(text('dirty')).toBe('false');
    click('edit');
    expect(text('dirty')).toBe('true');
  });

  it('marks a snapshot saved and clears the dirty flag', () => {
    click('edit');
    click('mark');
    expect(text('dirty')).toBe('false');
  });

  it('resets the baseline for a different document', () => {
    click('edit');
    click('reset');
    expect(text('dirty')).toBe('false');
  });

  it('runs a manual save and marks the returned snapshot', async () => {
    click('edit');
    await act(async () => {
      click('save');
    });
    expect(text('dirty')).toBe('false');
    expect(text('state')).toBe('saved');
    expect(text('error')).toBe('');
  });

  it('sets the manual error and a manual failure', async () => {
    click('edit');
    await act(async () => {
      click('refuse');
    });
    expect(text('error')).toBe('refused');
    expect(text('failure')).toBe('manual');
    expect(text('saving')).toBe('false');
  });

  it('keeps an autosave failure out of the manual error banner', async () => {
    click('edit');
    await act(async () => {
      click('auto-refuse');
    });
    expect(text('error')).toBe('');
    expect(text('failure')).toBe('autosave');
  });

  it('refuses a document that fails validation without attempting the write', async () => {
    const onValidatedSave = vi.fn();
    act(() => root.render(<SessionProbe onValidatedSave={onValidatedSave} />));
    click('edit');
    await act(async () => {
      click('validate-refuse');
    });

    expect(text('error')).toBe('not ready');
    expect(text('failure')).toBe('');
    expect(text('saving')).toBe('false');
    expect(onValidatedSave).not.toHaveBeenCalled();
  });

  it('does not keep a failure for a snapshot that no longer exists', async () => {
    click('edit');
    await act(async () => {
      click('refuse');
    });
    expect(text('failure')).toBe('manual');
    click('edit');
    expect(text('failure')).toBe('');
  });

  it('warns before unload only while the document is dirty', () => {
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);

    click('edit');
    const dirty = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(dirty);
    expect(dirty.defaultPrevented).toBe(true);
  });

  it('does not warn when the surface disables the warning', () => {
    act(() => root.render(<SessionProbe warnBeforeUnload={false} />));
    click('edit');
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('reports saving while a manual write is in flight', async () => {
    click('edit');
    act(() => {
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === 'pending')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(text('saving')).toBe('true');
    await act(async () => {
      click('resolve');
      await Promise.resolve();
    });
    expect(text('saving')).toBe('false');
    expect(text('dirty')).toBe('false');
  });
});

describe('useAutosave', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  it('writes once after the shared delay', async () => {
    const onSave = vi.fn();
    act(() => root.render(<AutosaveProbe onSave={onSave} />));
    act(() => {
      container.querySelector('button')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EDITOR_AUTOSAVE_DELAY_MS - 1);
    });
    expect(onSave).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});
