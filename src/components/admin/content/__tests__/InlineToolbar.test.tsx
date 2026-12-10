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
    const onOpenLinkEditor = vi.fn();
    await act(async () => {
      root.render(
        <InlineToolbar
          onApply={onApply}
          onOpenLinkEditor={onOpenLinkEditor}
          onCloseLinkEditor={vi.fn()}
          onApplyLink={() => null}
          onRemoveLink={vi.fn()}
          linkEditorOpen={false}
          linkEditorHref=""
        />
      );
    });
    return { onApply, onOpenLinkEditor };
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

  it('keeps the block-specific link popover route', async () => {
    const { onOpenLinkEditor } = await render();
    const link = button('Add or edit link');
    await act(async () => {
      link?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(onOpenLinkEditor).toHaveBeenCalledTimes(1);
  });
});
