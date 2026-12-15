// @vitest-environment jsdom-same-realm
'use client';

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useEditorHistory } from '@/components/admin/editorial/useEditorHistory';
import { EDITOR_HISTORY_PREPARE_EVENT } from '@/components/editor/editor-events';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function HistoryProbe() {
  const [snapshot, setSnapshot] = useState('A');
  const history = useEditorHistory({
    snapshot,
    restoreSnapshot: (value) => {
      if (value === 'BAD') return false;
      setSnapshot(value);
      return true;
    },
  });

  return (
    <div>
      <span data-testid="snapshot">{snapshot}</span>
      <span data-testid="undo">{String(history.canUndo)}</span>
      <span data-testid="redo">{String(history.canRedo)}</span>
      <button type="button" onClick={() => setSnapshot('B')}>
        edit-b
      </button>
      <button type="button" onClick={() => setSnapshot('C')}>
        edit-c
      </button>
      <button
        type="button"
        onClick={() => {
          history.noteEdit('type:title');
          setSnapshot((value) => `${value}!`);
        }}
      >
        type
      </button>
      <button type="button" onClick={history.undo}>
        undo
      </button>
      <button type="button" onClick={history.redo}>
        redo
      </button>
      <button type="button" onClick={() => history.applyWithHistory('D')}>
        recover
      </button>
      <button type="button" onClick={() => history.applyWithHistory('BAD')}>
        apply-bad
      </button>
      <button type="button" onClick={history.reset}>
        reset
      </button>
    </div>
  );
}

function NotedOnlyProbe() {
  const [snapshot, setSnapshot] = useState('A');
  const history = useEditorHistory({
    snapshot,
    restoreSnapshot: (value) => {
      setSnapshot(value);
      return true;
    },
    recordOnlyNoted: true,
  });
  return (
    <div>
      <span data-testid="snapshot">{snapshot}</span>
      <span data-testid="undo">{String(history.canUndo)}</span>
      <button type="button" onClick={() => setSnapshot('server-sync')}>
        sync
      </button>
      <button
        type="button"
        onClick={() => {
          history.noteEdit('type:title');
          setSnapshot('noted');
        }}
      >
        noted
      </button>
      <button type="button" onClick={history.undo}>
        undo
      </button>
    </div>
  );
}

describe('useEditorHistory', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<HistoryProbe />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const click = (label: string) =>
    act(() => {
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === label)
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

  const text = (testId: string) =>
    container.querySelector(`[data-testid="${testId}"]`)?.textContent ?? '';

  it('records edits and walks both directions', () => {
    click('edit-b');
    click('edit-c');
    expect(text('undo')).toBe('true');
    click('undo');
    expect(text('snapshot')).toBe('B');
    click('undo');
    expect(text('snapshot')).toBe('A');
    expect(text('undo')).toBe('false');
    click('redo');
    expect(text('snapshot')).toBe('B');
  });

  it('coalesces a run of typing into one undo step', () => {
    click('type');
    click('type');
    click('type');
    click('undo');
    expect(text('snapshot')).toBe('A');
  });

  it('records an external recovery as one undoable step', () => {
    click('edit-b');
    click('recover');
    expect(text('snapshot')).toBe('D');
    click('undo');
    expect(text('snapshot')).toBe('B');
  });

  it('ignores a rejected recovery without recording or arming the flag', () => {
    click('edit-b');
    click('undo');
    expect(text('redo')).toBe('true');
    click('apply-bad');
    expect(text('snapshot')).toBe('A');
    expect(text('undo')).toBe('false');
    expect(text('redo')).toBe('true');
    click('redo');
    expect(text('snapshot')).toBe('B');
  });

  it('lets a pending-edit holder consume an undo before history walks', () => {
    click('edit-b');
    const consume = (event: Event) => event.preventDefault();
    window.addEventListener(EDITOR_HISTORY_PREPARE_EVENT, consume);
    click('undo');
    expect(text('snapshot')).toBe('B');
    expect(text('undo')).toBe('true');
    window.removeEventListener(EDITOR_HISTORY_PREPARE_EVENT, consume);
    click('undo');
    expect(text('snapshot')).toBe('A');
  });

  it('clears redo when a new edit arrives', () => {
    click('edit-b');
    click('undo');
    expect(text('redo')).toBe('true');
    click('edit-c');
    expect(text('redo')).toBe('false');
  });

  it('clears both directions and treats the current snapshot as the new baseline', () => {
    click('edit-b');
    click('undo');
    expect(text('redo')).toBe('true');
    click('reset');
    expect(text('snapshot')).toBe('A');
    expect(text('undo')).toBe('false');
    expect(text('redo')).toBe('false');
    click('edit-c');
    click('undo');
    expect(text('snapshot')).toBe('A');
  });

  it('records only noted edits when the surface has programmatic state syncs', () => {
    act(() => root.render(<NotedOnlyProbe />));
    click('sync');
    expect(text('snapshot')).toBe('server-sync');
    expect(text('undo')).toBe('false');
    click('noted');
    expect(text('undo')).toBe('true');
    click('undo');
    expect(text('snapshot')).toBe('server-sync');
  });
});
