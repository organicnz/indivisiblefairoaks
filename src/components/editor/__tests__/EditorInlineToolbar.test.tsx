// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditorHistoryProvider } from '@/components/editor/EditorHistory';
import { EditorInlineToolbar } from '@/components/editor/EditorInlineToolbar';
import { applyInlineFormatCommand } from '@/components/editor/inline-commands';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('EditorInlineToolbar keyboard access', () => {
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

  const renderToolbar = async (onCommand = vi.fn()) => {
    await act(async () => {
      root.render(
        <EditorInlineToolbar
          variant="pill"
          commands={['bold', 'italic', 'underline']}
          onCommand={onCommand}
        />
      );
    });
    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('button'));
    return { buttons, onCommand };
  };

  const press = async (key: string) => {
    await act(async () => {
      (document.activeElement as HTMLElement).dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
      );
    });
  };

  it('uses one tab stop and moves with Arrow, Home, and End keys', async () => {
    const { buttons } = await renderToolbar();
    expect(buttons).toHaveLength(3);
    expect(container.querySelector('[role="toolbar"]')?.getAttribute('aria-label')).toBe(
      'Text formatting'
    );
    expect(buttons.map((button) => button.tabIndex)).toEqual([0, -1, -1]);

    await act(async () => {
      buttons[0]?.focus();
    });
    await press('ArrowRight');
    expect(document.activeElement).toBe(buttons[1]);
    expect(buttons.map((button) => button.tabIndex)).toEqual([-1, 0, -1]);

    await press('End');
    expect(document.activeElement).toBe(buttons[2]);
    await press('Home');
    expect(document.activeElement).toBe(buttons[0]);
    await press('ArrowLeft');
    expect(document.activeElement).toBe(buttons[2]);
  });

  it('activates pill commands with Enter and Space', async () => {
    const { buttons, onCommand } = await renderToolbar();
    await act(async () => {
      buttons[0]?.focus();
    });

    await press('Enter');
    await press(' ');

    expect(onCommand).toHaveBeenCalledTimes(2);
    expect(onCommand).toHaveBeenNthCalledWith(1, 'bold');
    expect(onCommand).toHaveBeenNthCalledWith(2, 'bold');
  });

  it('runs block commands on pointer down and keeps the caller title', async () => {
    const onCommand = vi.fn();
    await act(async () => {
      root.render(
        <EditorInlineToolbar
          variant="block"
          commands={['bold']}
          onCommand={onCommand}
          titleFor={() => 'Bold (Ctrl+B)'}
        />
      );
    });
    const button = container.querySelector<HTMLButtonElement>('button');
    expect(button?.title).toBe('Bold (Ctrl+B)');
    expect(button?.getAttribute('aria-label')).toBe('Bold');
    expect(button?.getAttribute('aria-keyshortcuts')).toBe('Meta+B Control+B');

    await act(async () => {
      button?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });
    expect(onCommand).toHaveBeenCalledWith('bold');
  });

  it('inherits undo/redo controls from the shared history provider', async () => {
    const onUndo = vi.fn();
    const onRedo = vi.fn();
    const renderWithHistory = async (canUndo: boolean, canRedo: boolean) => {
      await act(async () => {
        root.render(
          <EditorHistoryProvider
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={onUndo}
            onRedo={onRedo}
          >
            <EditorInlineToolbar variant="pill" commands={['bold']} onCommand={vi.fn()} />
          </EditorHistoryProvider>
        );
      });
    };
    const historyButton = (label: string) =>
      container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);

    await renderWithHistory(false, false);
    expect(historyButton('Undo')?.disabled).toBe(true);
    expect(historyButton('Redo')?.disabled).toBe(true);
    expect(historyButton('Undo')?.title).toBe('Undo (⌘Z)');
    expect(historyButton('Redo')?.title).toBe('Redo (⌘⇧Z)');

    await renderWithHistory(true, true);
    await act(async () => {
      historyButton('Undo')?.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      );
    });
    expect(onUndo).toHaveBeenCalledTimes(1);

    await act(async () => {
      historyButton('Redo')?.focus();
      historyButton('Redo')?.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
    expect(onRedo).toHaveBeenCalledTimes(1);
  });
});

describe('applyInlineFormatCommand link handling', () => {
  it('does nothing instead of opening a blocking prompt', () => {
    const promptSpy = vi.spyOn(window, 'prompt');

    expect(() => applyInlineFormatCommand('link')).not.toThrow();
    expect(() => applyInlineFormatCommand('editLink')).not.toThrow();
    expect(promptSpy).not.toHaveBeenCalled();
  });
});
