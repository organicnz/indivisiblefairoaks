// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type NewsletterEditorDialog,
  useNewsletterEditorDialog,
} from '@/components/newsletters/useNewsletterEditorDialog';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const record: CivicNewsletterRecord = {
  slug: 'summer-bulletin',
  title: 'Summer Bulletin',
  date_label: 'July 2026',
  description: 'Summer organizing update.',
  body: '<p>Full issue.</p>',
  pdf_url: null,
  archive_url: null,
  topics: ['Election Defense'],
  sort_order: 10,
  published_at: '2026-07-01T00:00:00.000Z',
};

let dialog: NewsletterEditorDialog;

function Harness() {
  dialog = useNewsletterEditorDialog();
  return (
    <button type="button" data-testid="opener">
      Open bulletin editor
    </button>
  );
}

describe('useNewsletterEditorDialog', () => {
  let container: HTMLDivElement;
  let root: Root;
  let frames: FrameRequestCallback[];

  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.unstubAllGlobals();
  });

  const render = async () => {
    await act(async () => {
      root.render(<Harness />);
    });
    const opener = container.querySelector<HTMLButtonElement>('[data-testid="opener"]');
    if (!opener) throw new Error('opener did not render');
    return opener;
  };

  const flushFrame = () => {
    act(() => {
      const queued = frames;
      frames = [];
      for (const frame of queued) frame(0);
    });
  };

  it('opens edit and create sessions with the shared record contract', async () => {
    await render();

    await act(async () => {
      dialog.openEdit(record);
    });
    expect(dialog.isOpen).toBe(true);
    expect(dialog.editingNewsletter).toBe(record);

    await act(async () => {
      dialog.openCreate();
    });
    expect(dialog.isOpen).toBe(true);
    expect(dialog.editingNewsletter).toBeNull();
  });

  it('closes and returns focus to the control that opened the modal', async () => {
    const opener = await render();
    opener.focus();
    expect(document.activeElement).toBe(opener);

    await act(async () => {
      dialog.openEdit(record);
    });
    expect(frames).toHaveLength(0);

    await act(async () => {
      dialog.close();
    });
    expect(dialog.isOpen).toBe(false);
    expect(frames).toHaveLength(1);
    flushFrame();

    expect(document.activeElement).toBe(opener);
  });

  it('ignores a disconnected opener when returning focus', async () => {
    await render();
    const externalOpener = document.createElement('button');
    document.body.appendChild(externalOpener);
    externalOpener.focus();

    await act(async () => {
      dialog.openCreate();
    });
    await act(async () => {
      dialog.close();
    });

    externalOpener.remove();
    expect(() => flushFrame()).not.toThrow();
  });
});
