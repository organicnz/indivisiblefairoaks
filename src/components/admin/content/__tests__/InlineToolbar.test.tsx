'use client';

// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InlineToolbar } from '@/components/admin/content/InlineToolbar';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('admin block InlineToolbar', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = '';
  });

  const render = async () => {
    const onApply = vi.fn();
    const onEmojiSelect = vi.fn(() => true);
    const onOpenLinkEditor = vi.fn();
    await act(async () => {
      root.render(
        <InlineToolbar
          onApply={onApply}
          onEmojiSelect={onEmojiSelect}
          onOpenLinkEditor={onOpenLinkEditor}
          onCloseLinkEditor={vi.fn()}
          onApplyLink={() => null}
          onRemoveLink={vi.fn()}
          linkEditorOpen={false}
          linkEditorHref=""
        />
      );
    });
    return { onApply, onEmojiSelect, onOpenLinkEditor };
  };

  const button = (label: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (candidate) => candidate.getAttribute('aria-label') === label
    );

  it('renders the shared shell with the block editor Ctrl-key titles', async () => {
    const { onApply } = await render();
    expect(container.querySelector('[role="toolbar"]')?.getAttribute('aria-label')).toBe(
      'Text formatting'
    );
    expect(button('Bold')?.title).toBe('Bold (Ctrl+B)');
    expect(button('Italic')?.title).toBe('Italic (Ctrl+I)');
    expect(button('Underline')?.title).toBe('Underline (Ctrl+U)');

    const bold = button('Bold');
    await act(async () => {
      bold?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(onApply).toHaveBeenCalledWith('bold');

    await act(async () => {
      bold?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
    expect(onApply).toHaveBeenLastCalledWith('bold');
    expect(onApply).toHaveBeenCalledTimes(2);
  });

  it('exposes every shared inline mark and clear command from the registry', async () => {
    const { onApply } = await render();
    for (const [label, command] of [
      ['Strikethrough', 'strikethrough'],
      ['Inline Code', 'code'],
      ['Highlight', 'highlight'],
      ['Clear formatting', 'clear'],
    ] as const) {
      const control = button(label);
      if (!control) throw new Error(`No button labelled ${label}`);
      await act(async () => {
        control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      });
      expect(onApply).toHaveBeenLastCalledWith(command);
    }
  });

  it('keeps the block-specific link popover route', async () => {
    const { onOpenLinkEditor } = await render();
    const link = button('Add or edit link');
    await act(async () => {
      link?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(onOpenLinkEditor).toHaveBeenCalledTimes(1);
  });

  it('mounts the shared emoji picker and forwards the chosen emoji', async () => {
    const { onEmojiSelect } = await render();
    const trigger = button('Insert emoji');
    expect(trigger).not.toBeNull();
    await act(async () => {
      trigger?.click();
    });
    const option = document.querySelector<HTMLButtonElement>(
      '[data-emoji-option][aria-label="grinning face emoji"]'
    );
    if (!option) throw new Error('expected the shared emoji picker');
    await act(async () => {
      option.click();
    });
    expect(onEmojiSelect).toHaveBeenCalledWith('😀');
  });
});
