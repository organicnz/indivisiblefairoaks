// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CalloutBlockEditor } from '@/components/visual-edit/composer/content/CalloutBlockEditor';
import type { Block } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('CalloutBlockEditor', () => {
  let container: HTMLDivElement;
  let root: Root;

  const callout: Extract<Block, { type: 'callout' }> = {
    id: 'callout-1',
    type: 'callout',
    tone: 'info',
    html: '<strong>Alert</strong> and <a href="/news">news</a>',
  };

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it('edits the callout as rich text instead of raw HTML', async () => {
    const setCurrentBlock = vi.fn();

    await act(async () => {
      root.render(<CalloutBlockEditor currentBlock={callout} setCurrentBlock={setCurrentBlock} />);
    });

    const editor = container.querySelector('[role="textbox"][aria-labelledby]');
    expect(editor).not.toBeNull();
    expect(editor?.getAttribute('aria-labelledby')).toBeTruthy();
    expect(editor?.innerHTML).toContain('<strong>Alert</strong>');
    expect(editor?.innerHTML).toContain('<a href="/news">news</a>');
    expect(container.querySelector('textarea')).toBeNull();

    const warning = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === 'warning'
    );
    expect(warning).not.toBeUndefined();
    await act(async () => {
      warning?.click();
    });
    expect(setCurrentBlock).toHaveBeenCalledWith({ ...callout, tone: 'warning' }, null);
  });

  it('keeps the raw-HTML escape hatch', async () => {
    await act(async () => {
      root.render(<CalloutBlockEditor currentBlock={callout} setCurrentBlock={vi.fn()} />);
    });

    const toggle = container.querySelector<HTMLButtonElement>('button[aria-label="Edit raw HTML"]');
    expect(toggle).not.toBeNull();
    await act(async () => {
      toggle?.click();
    });

    const textarea = container.querySelector('textarea');
    expect(textarea).not.toBeNull();
    expect(textarea?.value).toBe(callout.html);
  });
});
