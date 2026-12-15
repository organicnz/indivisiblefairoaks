// @vitest-environment jsdom-same-realm
'use client';

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EDITOR_DRAFT_WRITE_DELAY_MS,
  useDraftRecovery,
} from '@/components/admin/editorial/useDraftRecovery';
import { draftKey, readDraft, writeDraft } from '@/lib/draft-recovery';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function RecoveryProbe({
  contentId = 7,
  enabled = true,
  serverSnapshot = 'server',
  snapshot,
  dirty,
  reject = false,
}: {
  contentId?: number | string;
  enabled?: boolean;
  serverSnapshot?: string;
  snapshot: string;
  dirty: boolean;
  reject?: boolean;
}) {
  const [applied, setApplied] = useState('');
  const { recovered, accept, discard, clear } = useDraftRecovery({
    contentId,
    enabled,
    serverSnapshot,
    snapshot,
    dirty,
    applySnapshot: (value) => {
      if (reject) return false;
      setApplied(value);
      return true;
    },
  });
  return (
    <div>
      <span data-testid="offered">{String(Boolean(recovered))}</span>
      <span data-testid="applied">{applied}</span>
      <button type="button" onClick={accept}>
        accept
      </button>
      <button type="button" onClick={discard}>
        discard
      </button>
      <button type="button" onClick={clear}>
        clear
      </button>
    </div>
  );
}

describe('useDraftRecovery', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    window.localStorage.clear();
    vi.useRealTimers();
  });

  const text = (testId: string) =>
    container.querySelector(`[data-testid="${testId}"]`)?.textContent ?? '';

  const click = (label: string) =>
    act(() => {
      [...container.querySelectorAll('button')]
        .find((button) => button.textContent === label)
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

  it('offers a differing stored draft without applying it', () => {
    writeDraft(7, 'local');
    act(() =>
      root.render(<RecoveryProbe serverSnapshot="server" snapshot="server" dirty={false} />)
    );
    expect(text('offered')).toBe('true');
    expect(text('applied')).toBe('');
  });

  it('does not offer a draft that matches the server', () => {
    writeDraft(7, 'server');
    act(() =>
      root.render(<RecoveryProbe serverSnapshot="server" snapshot="server" dirty={false} />)
    );
    expect(text('offered')).toBe('false');
  });

  it('keeps the stored copy while the offer is pending', () => {
    writeDraft(7, 'local');
    act(() =>
      root.render(<RecoveryProbe serverSnapshot="server" snapshot="server" dirty={false} />)
    );
    expect(text('offered')).toBe('true');
    // A reload before the author chooses must still find the draft.
    expect(readDraft(7)?.snapshot).toBe('local');
  });

  it('applies an accepted draft and clears the offer', () => {
    writeDraft(7, 'local');
    act(() =>
      root.render(<RecoveryProbe serverSnapshot="server" snapshot="server" dirty={false} />)
    );
    click('accept');
    expect(text('applied')).toBe('local');
    expect(text('offered')).toBe('false');
  });

  it('keeps the offer and stored copy when the snapshot is rejected', () => {
    writeDraft(7, 'local');
    act(() =>
      root.render(<RecoveryProbe serverSnapshot="server" snapshot="server" dirty={false} reject />)
    );
    click('accept');
    expect(text('applied')).toBe('');
    expect(text('offered')).toBe('true');
    expect(readDraft(7)?.snapshot).toBe('local');
  });

  it('discards the stored draft', () => {
    writeDraft(7, 'local');
    act(() =>
      root.render(<RecoveryProbe serverSnapshot="server" snapshot="server" dirty={false} />)
    );
    click('discard');
    expect(readDraft(7)).toBeNull();
  });

  it('writes the local copy only while the document is dirty', async () => {
    act(() =>
      root.render(<RecoveryProbe serverSnapshot="server" snapshot="clean" dirty={false} />)
    );
    act(() => root.render(<RecoveryProbe serverSnapshot="server" snapshot="changed" dirty />));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EDITOR_DRAFT_WRITE_DELAY_MS);
    });
    expect(window.localStorage.getItem(draftKey(7))).not.toBeNull();
  });

  it('scopes composer and bulletin drafts by string keys', () => {
    const scope = 'composer:page-9:block-2';
    writeDraft(scope, 'composer-local');
    act(() =>
      root.render(
        <RecoveryProbe contentId={scope} serverSnapshot="server" snapshot="server" dirty={false} />
      )
    );
    expect(text('offered')).toBe('true');
    expect(readDraft(scope)?.snapshot).toBe('composer-local');
    click('accept');
    expect(text('applied')).toBe('composer-local');
  });

  it('leaves an inactive scope alone and offers its draft when enabled again', () => {
    const scope = 'newsletter:new';
    writeDraft(scope, 'local');
    act(() =>
      root.render(
        <RecoveryProbe
          contentId={scope}
          enabled={false}
          serverSnapshot="server"
          snapshot="server"
          dirty={false}
        />
      )
    );
    expect(text('offered')).toBe('false');
    expect(readDraft(scope)?.snapshot).toBe('local');

    act(() =>
      root.render(
        <RecoveryProbe
          contentId={scope}
          enabled
          serverSnapshot="server"
          snapshot="server"
          dirty={false}
        />
      )
    );
    expect(text('offered')).toBe('true');
  });

  it('clears the stored copy on an explicit clear without changing the offer state', () => {
    const scope = 'newsletter:summer-bulletin';
    writeDraft(scope, 'local');
    act(() =>
      root.render(
        <RecoveryProbe contentId={scope} serverSnapshot="server" snapshot="server" dirty={false} />
      )
    );
    expect(text('offered')).toBe('true');
    click('clear');
    expect(text('offered')).toBe('false');
    expect(readDraft(scope)).toBeNull();
  });

  it('cancels a pending write timer on clear and on discard', async () => {
    act(() => root.render(<RecoveryProbe serverSnapshot="server" snapshot="changed" dirty />));
    click('clear');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EDITOR_DRAFT_WRITE_DELAY_MS + 100);
    });
    expect(readDraft(7)).toBeNull();

    act(() =>
      root.render(<RecoveryProbe serverSnapshot="server" snapshot="changed-again" dirty />)
    );
    click('discard');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(EDITOR_DRAFT_WRITE_DELAY_MS + 100);
    });
    expect(readDraft(7)).toBeNull();
  });

  it('does not clear the stored copy while the scope is inactive', () => {
    const scope = 'newsletter:new';
    writeDraft(scope, 'local');
    act(() =>
      root.render(
        <RecoveryProbe
          contentId={scope}
          enabled={false}
          serverSnapshot="server"
          snapshot="server"
          dirty={false}
        />
      )
    );
    expect(text('offered')).toBe('false');
    click('accept');
    click('discard');
    click('clear');
    expect(readDraft(scope)?.snapshot).toBe('local');
  });
});
