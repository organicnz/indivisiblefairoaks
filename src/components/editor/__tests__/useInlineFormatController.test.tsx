// @vitest-environment jsdom-same-realm
'use client';

import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SelectionFormat } from '@/lib/rich-text-format';
import { inlineSurfaceState } from '../inline-commands';
import {
  type InlineFormatController,
  type UseInlineFormatControllerOptions,
  useInlineFormatController,
} from '../useInlineFormatController';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let latest: InlineFormatController | null = null;

function Harness({ options }: { options: UseInlineFormatControllerOptions }) {
  const controller = useInlineFormatController(options);
  latest = controller;
  return <div data-link-open={controller.linkEntry.isOpen ? 'true' : 'false'} />;
}

const EMPTY_FORMAT: SelectionFormat = { commands: [], link: false };

function controllerOptions(
  overrides: Partial<UseInlineFormatControllerOptions> = {}
): UseInlineFormatControllerOptions {
  return {
    surface: 'composer',
    format: EMPTY_FORMAT,
    getEditor: () => null,
    onCommit: vi.fn(),
    refresh: vi.fn(),
    ...overrides,
  };
}

function makeEditor(html: string): HTMLDivElement {
  const editor = document.createElement('div');
  editor.setAttribute('contenteditable', 'true');
  editor.innerHTML = html;
  document.body.appendChild(editor);
  return editor;
}

function selectText(editor: HTMLElement, text: string): void {
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let node: Text | null = null;
  while (walker.nextNode()) {
    const candidate = walker.currentNode as Text;
    if (candidate.data.includes(text)) {
      node = candidate;
      break;
    }
  }
  if (!node) throw new Error(`selection text not found: ${text}`);
  const start = node.data.indexOf(text);
  const range = document.createRange();
  range.setStart(node, start);
  range.setEnd(node, start + text.length);
  const selection = window.getSelection();
  if (!selection) throw new Error('expected a selection');
  selection.removeAllRanges();
  selection.addRange(range);
}

describe('useInlineFormatController', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    latest = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    window.getSelection()?.removeAllRanges();
    document.body.innerHTML = '';
    container.remove();
  });

  it('derives commands and pressed state from the shared registry for its surface', () => {
    const format: SelectionFormat = { commands: ['bold', 'highlight'], link: true };
    const options = controllerOptions({ surface: 'composer', format });
    act(() => root.render(<Harness options={options} />));
    expect(latest?.surfaceState).toEqual(inlineSurfaceState('composer', format));

    act(() => root.render(<Harness options={{ ...options, surface: 'table' }} />));
    expect(latest?.surfaceState).toEqual(inlineSurfaceState('table', format));
  });

  it('applies inline commands, commits with null intent and refreshes the surface', () => {
    const editor = makeEditor('<p>Alpha Beta</p>');
    const onCommit = vi.fn();
    const refresh = vi.fn();
    act(() =>
      root.render(
        <Harness
          options={controllerOptions({
            getEditor: () => editor,
            onCommit,
            refresh,
          })}
        />
      )
    );
    selectText(editor, 'Alpha');

    act(() => latest?.applyCommand('bold'));

    expect(editor.querySelector('strong')?.textContent).toBe('Alpha');
    expect(onCommit).toHaveBeenCalledWith(editor, null);
    expect(refresh).toHaveBeenCalledWith(editor);

    onCommit.mockClear();
    refresh.mockClear();
    act(() => latest?.applyCommand('unlink'));
    expect(onCommit).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('routes link commands through the shared dialog, validates and cancels', () => {
    const editor = makeEditor('<p>Alpha Beta</p>');
    const onCommit = vi.fn();
    const refresh = vi.fn();
    act(() =>
      root.render(
        <Harness
          options={controllerOptions({
            getEditor: () => editor,
            onCommit,
            refresh,
          })}
        />
      )
    );
    selectText(editor, 'Alpha');

    act(() => latest?.applyCommand('link'));
    expect(latest?.linkEntry.isOpen).toBe(true);
    expect(onCommit).not.toHaveBeenCalled();

    act(() => latest?.linkEntry.setHref('javascript:alert(1)'));
    act(() => latest?.linkEntry.confirm());
    expect(latest?.linkEntry.isOpen).toBe(true);
    expect(latest?.linkEntry.error).toBeTruthy();
    expect(onCommit).not.toHaveBeenCalled();

    act(() => latest?.linkEntry.setHref('/news'));
    act(() => latest?.linkEntry.confirm());
    expect(latest?.linkEntry.isOpen).toBe(false);
    expect(editor.querySelector('a')?.getAttribute('href')).toBe('/news');
    expect(onCommit).toHaveBeenCalledWith(editor, null);
    expect(refresh).toHaveBeenCalledWith(editor);

    onCommit.mockClear();
    refresh.mockClear();
    selectText(editor, 'Beta');
    act(() => latest?.applyCommand('link'));
    expect(latest?.linkEntry.isOpen).toBe(true);
    act(() => latest?.linkEntry.close());
    expect(latest?.linkEntry.isOpen).toBe(false);
    expect(window.getSelection()?.toString()).toBe('Beta');
    expect(onCommit).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledWith(editor);
  });

  it('inserts a table link through the dialog and unlinks it through the range engine', () => {
    const editor = makeEditor('<p>Alpha Beta</p>');
    const onCommit = vi.fn();
    const refresh = vi.fn();
    act(() =>
      root.render(
        <Harness
          options={controllerOptions({
            surface: 'table',
            getEditor: () => editor,
            onCommit,
            refresh,
            unavailable: { reason: 'The table cell is no longer on the page.', keepOpen: false },
          })}
        />
      )
    );
    selectText(editor, 'Alpha');
    act(() => latest?.applyCommand('link'));
    act(() => latest?.linkEntry.setHref('/news'));
    act(() => latest?.linkEntry.confirm());

    expect(editor.querySelector('a')?.getAttribute('href')).toBe('/news');
    expect(latest?.linkEntry.isOpen).toBe(false);
    expect(onCommit).toHaveBeenCalledWith(editor, null);
    expect(refresh).toHaveBeenCalledWith(editor);

    onCommit.mockClear();
    refresh.mockClear();
    selectText(editor, 'Alpha');
    act(() => latest?.applyCommand('unlink'));
    expect(editor.querySelector('a')).toBeNull();
    expect(editor.textContent).toBe('Alpha Beta');
    expect(onCommit).toHaveBeenCalledWith(editor, null);
    expect(refresh).toHaveBeenCalledWith(editor);
  });

  it('keeps the composer dialog open when its editor disconnects', () => {
    const editor = makeEditor('<p>Alpha</p>');
    const onCommit = vi.fn();
    act(() =>
      root.render(
        <Harness
          options={controllerOptions({
            getEditor: () => editor,
            onCommit,
          })}
        />
      )
    );
    selectText(editor, 'Alpha');
    act(() => latest?.applyCommand('link'));
    editor.remove();
    act(() => latest?.linkEntry.setHref('/news'));
    act(() => latest?.linkEntry.confirm());

    expect(latest?.linkEntry.isOpen).toBe(true);
    expect(latest?.linkEntry.error).toBe('The editor is no longer on the page.');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('closes a table link dialog with its own refusal when the cell disconnects', () => {
    const editor = makeEditor('<p>Alpha</p>');
    const onCommit = vi.fn();
    act(() =>
      root.render(
        <Harness
          options={controllerOptions({
            surface: 'table',
            getEditor: () => editor,
            onCommit,
            unavailable: { reason: 'The table cell is no longer on the page.', keepOpen: false },
          })}
        />
      )
    );
    selectText(editor, 'Alpha');
    act(() => latest?.applyCommand('link'));
    editor.remove();
    act(() => latest?.linkEntry.setHref('/news'));
    act(() => latest?.linkEntry.confirm());

    expect(latest?.linkEntry.isOpen).toBe(false);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('inserts an emoji into the captured editor and falls back when it disconnects', () => {
    const capturedEditor = makeEditor('<p>Alpha</p>');
    const fallbackEditor = makeEditor('<p>Beta</p>');
    let activeEditor: HTMLElement | null = capturedEditor;
    const onCommit = vi.fn();
    const refresh = vi.fn();
    act(() =>
      root.render(
        <Harness
          options={controllerOptions({
            getEditor: () => activeEditor,
            onCommit,
            refresh,
          })}
        />
      )
    );
    selectText(capturedEditor, 'Alpha');

    act(() => latest?.onEmojiOpenChange(true));
    activeEditor = fallbackEditor;
    let inserted = false;
    act(() => {
      inserted = latest?.insertEmoji('😀') ?? false;
    });

    expect(inserted).toBe(true);
    expect(capturedEditor.textContent).toBe('😀');
    expect(fallbackEditor.textContent).toBe('Beta');
    expect(onCommit).toHaveBeenCalledWith(capturedEditor, null);
    expect(refresh).toHaveBeenCalledWith(capturedEditor);

    onCommit.mockClear();
    refresh.mockClear();
    capturedEditor.remove();
    selectText(fallbackEditor, 'Beta');
    act(() => latest?.onEmojiOpenChange(true));
    let fallbackInserted = false;
    act(() => {
      fallbackInserted = latest?.insertEmoji('🎉') ?? false;
    });
    expect(fallbackInserted).toBe(true);
    expect(fallbackEditor.textContent).toBe('🎉');
    expect(onCommit).toHaveBeenCalledWith(fallbackEditor, null);
    expect(refresh).toHaveBeenCalledWith(fallbackEditor);

    onCommit.mockClear();
    activeEditor = null;
    act(() => latest?.onEmojiOpenChange(true));
    expect(latest?.insertEmoji('x')).toBe(false);
    expect(onCommit).not.toHaveBeenCalled();
  });
});
