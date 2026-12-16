// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type SelectionFormatController,
  type UseSelectionFormatOptions,
  useSelectionFormat,
} from '@/components/editor/useSelectionFormat';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let latest: SelectionFormatController | null = null;

function Harness({
  options,
  onRender,
}: {
  options: UseSelectionFormatOptions;
  onRender?: () => void;
}) {
  const controller = useSelectionFormat(options);
  latest = controller;
  onRender?.();
  return null;
}

function selectText(element: HTMLElement, needle: string) {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const index = node.textContent?.indexOf(needle) ?? -1;
    if (index >= 0) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return range;
    }
    node = walker.nextNode();
  }
  throw new Error(`No text ${needle}`);
}

function placeCaret(node: Node, offset: number) {
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function makeEditor(html: string) {
  const editor = document.createElement('div');
  editor.setAttribute('contenteditable', 'true');
  editor.innerHTML = html;
  document.body.appendChild(editor);
  return editor;
}

describe('useSelectionFormat', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    latest = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    window.getSelection()?.removeAllRanges();
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = '';
    window.getSelection()?.removeAllRanges();
    vi.restoreAllMocks();
  });

  it('reads the shared format on mount and follows selectionchange with structural equality', () => {
    const editor = makeEditor(
      '<strong>Bold</strong> <mark>Marked</mark> <a href="/events">Events</a>'
    );
    let renders = 0;
    act(() => {
      root.render(
        <Harness
          options={{ getEditor: () => editor, signals: 'selection' }}
          onRender={() => {
            renders += 1;
          }}
        />
      );
    });
    expect(latest?.format).toEqual({ commands: [], link: false });

    selectText(editor, 'Bold');
    act(() => document.dispatchEvent(new Event('selectionchange')));
    expect(latest?.format).toEqual({ commands: ['bold'], link: false });

    const rendersAfterBold = renders;
    act(() => document.dispatchEvent(new Event('selectionchange')));
    expect(latest?.format).toEqual({ commands: ['bold'], link: false });
    expect(renders).toBe(rendersAfterBold);

    // Highlight is selected-range only: a caret inside <mark> is not active.
    const markText = editor.querySelector('mark')?.firstChild as Text;
    placeCaret(markText, 2);
    act(() => document.dispatchEvent(new Event('selectionchange')));
    expect(latest?.format).toEqual({ commands: [], link: false });

    selectText(editor, 'Marked');
    act(() => document.dispatchEvent(new Event('selectionchange')));
    expect(latest?.format).toEqual({ commands: ['highlight'], link: false });

    selectText(editor, 'Events');
    act(() => document.dispatchEvent(new Event('selectionchange')));
    expect(latest?.format).toEqual({ commands: [], link: true });
  });

  it('refreshes an explicit editor immediately, bypassing the signal gate', () => {
    const editor = makeEditor('<em>Focus</em>');
    selectText(editor, 'Focus');
    const shouldSync = vi.fn(() => false);
    act(() => {
      root.render(<Harness options={{ getEditor: () => null, signals: 'document', shouldSync }} />);
    });
    expect(latest?.format).toEqual({ commands: [], link: false });

    act(() => latest?.refresh(editor));
    expect(latest?.format).toEqual({ commands: ['italic'], link: false });
  });

  it('observes document gestures and honors shouldSync while refresh bypasses it', () => {
    const editor = makeEditor('<strong>Ready</strong> <em>now</em>');
    let allow = true;
    const onGesture = vi.fn();
    const shouldSync = vi.fn((target: HTMLElement | null) => allow && target !== null);
    act(() => {
      root.render(
        <Harness
          options={{ getEditor: () => editor, signals: 'document', onGesture, shouldSync }}
        />
      );
    });

    selectText(editor, 'Ready');
    act(() => document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
    expect(onGesture).toHaveBeenCalledWith(editor);
    expect(latest?.format).toEqual({ commands: ['bold'], link: false });

    allow = false;
    selectText(editor, 'now');
    act(() => document.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })));
    expect(latest?.format).toEqual({ commands: ['bold'], link: false });

    act(() => latest?.refresh());
    expect(latest?.format).toEqual({ commands: ['italic'], link: false });
  });

  it('observes element gestures, clears foreign editables and detaches when disabled', () => {
    const editor = makeEditor('<strong>One</strong> <em>Two</em>');
    const other = makeEditor('<u>Other</u>');
    const onGesture = vi.fn();
    const addDocument = vi.spyOn(document, 'addEventListener');
    const removeDocument = vi.spyOn(document, 'removeEventListener');
    const options: UseSelectionFormatOptions = {
      getEditor: () => editor,
      element: editor,
      signals: 'element',
      onGesture,
      clearOnForeignEditable: true,
    };
    act(() => root.render(<Harness options={options} />));

    selectText(editor, 'One');
    act(() => editor.dispatchEvent(new Event('focus')));
    expect(onGesture).toHaveBeenLastCalledWith(editor);
    expect(latest?.format).toEqual({ commands: ['bold'], link: false });

    selectText(editor, 'Two');
    act(() => editor.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
    expect(latest?.format).toEqual({ commands: ['italic'], link: false });

    const otherText = other.querySelector('u')?.firstChild as Text;
    placeCaret(otherText, 1);
    act(() => document.dispatchEvent(new Event('selectionchange')));
    expect(latest?.format).toEqual({ commands: [], link: false });

    // A fresh region reads the active selection when re-enabled.
    selectText(editor, 'One');
    const subscriptionSignals = ['selectionchange', 'focus', 'keyup', 'mouseup', 'input'];
    const documentAdds = () =>
      addDocument.mock.calls.filter(([type]) => subscriptionSignals.includes(String(type)));
    const documentRemoves = () =>
      removeDocument.mock.calls.filter(([type]) => subscriptionSignals.includes(String(type)));
    act(() => root.render(<Harness options={{ ...options, enabled: false }} />));
    const added = documentAdds();
    const removed = documentRemoves();
    expect(added).toHaveLength(5);
    expect(removed.map(([type]) => type).sort()).toEqual(added.map(([type]) => type).sort());

    selectText(editor, 'Two');
    act(() => {
      editor.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      document.dispatchEvent(new Event('selectionchange'));
    });
    expect(latest?.format).toEqual({ commands: [], link: false });

    act(() => root.render(<Harness options={options} />));
    expect(latest?.format).toEqual({ commands: ['italic'], link: false });
  });

  it('removes document and gesture listeners on unmount and follows a late element target', () => {
    const editor = makeEditor('<strong>One</strong>');
    const localContainer = document.createElement('div');
    document.body.appendChild(localContainer);
    const localRoot = createRoot(localContainer);
    const addDocument = vi.spyOn(document, 'addEventListener');
    const removeDocument = vi.spyOn(document, 'removeEventListener');
    let target: HTMLElement | null = null;

    act(() => {
      localRoot.render(
        <Harness options={{ getEditor: () => target, signals: 'element', enabled: true }} />
      );
    });
    // A lazy target that appears after mount receives element gestures.
    target = editor;
    selectText(editor, 'One');
    act(() => editor.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
    expect(latest?.format).toEqual({ commands: ['bold'], link: false });

    act(() => localRoot.unmount());

    for (const type of ['selectionchange', 'focus', 'keyup', 'mouseup', 'input']) {
      const added = addDocument.mock.calls.filter(([event]) => event === type);
      const removed = removeDocument.mock.calls.filter(([event]) => event === type);
      expect(added, type).toHaveLength(1);
      expect(removed, type).toHaveLength(added.length);
    }
    localContainer.remove();
  });
});
