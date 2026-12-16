// @vitest-environment jsdom-same-realm
'use client';

import { act, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inlineHtmlFromElement, inlineHtmlFromStored } from '@/lib/blocks/paste';
import { selectionRangeInEditor } from '@/lib/rich-text-dom';
import {
  type ContentEditableBinding,
  type UseContentEditableBindingOptions,
  useContentEditableBinding,
} from '../useContentEditableBinding';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let latest: ContentEditableBinding | null = null;

function Harness({ options }: { options: UseContentEditableBindingOptions }) {
  const binding = useContentEditableBinding(options);
  latest = binding;
  return (
    <div>
      <div {...binding.editableProps} data-testid="editable" />
    </div>
  );
}

function options(
  overrides: Partial<UseContentEditableBindingOptions> = {}
): UseContentEditableBindingOptions {
  return {
    value: 'Hello',
    onChange: vi.fn(),
    id: 'shared-editable',
    ariaLabel: 'Shared editor',
    ...overrides,
  };
}

function makeRange(editor: HTMLElement, needle: string): Range {
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const text = node.textContent ?? '';
    const index = text.indexOf(needle);
    if (index >= 0) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      return range;
    }
    node = walker.nextNode();
  }
  throw new Error(`No text ${needle}`);
}

function selectText(editor: HTMLElement, needle: string): void {
  const range = makeRange(editor, needle);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function placeCaret(editor: HTMLElement, needle: string, offset = 0): void {
  if (!needle) {
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return;
  }
  const range = makeRange(editor, needle);
  range.setStart(range.startContainer, range.startOffset + offset);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function keydown(editor: HTMLElement, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent('keydown', {
    key,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  act(() => {
    editor.dispatchEvent(event);
  });
  return event;
}

function paste(editor: HTMLElement, html: string, text: string): Event {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      getData: (type: string) => (type === 'text/html' ? html : type === 'text/plain' ? text : ''),
    },
  });
  act(() => {
    editor.dispatchEvent(event);
  });
  return event;
}

describe('useContentEditableBinding', () => {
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

  const editable = () =>
    container.querySelector<HTMLElement>('[data-testid="editable"]') as HTMLElement;

  it('renders the shared editable contract and syncs only on external value changes', () => {
    const onChange = vi.fn();
    act(() => root.render(<Harness options={options({ onChange })} />));
    const editor = editable();

    expect(editor.id).toBe('shared-editable');
    expect(editor.getAttribute('role')).toBe('textbox');
    expect(editor.getAttribute('tabindex')).toBe('0');
    expect(editor.getAttribute('contenteditable')).toBe('true');
    expect(editor.getAttribute('aria-multiline')).toBe('true');
    expect(editor.getAttribute('aria-label')).toBe('Shared editor');
    expect(editor.getAttribute('data-editor-table-cell')).toBeNull();
    expect(editor.className).toContain('cw-inline-editor');
    expect(editor.innerHTML).toBe('Hello');

    // A local edit is not overwritten when the parent re-renders the same value.
    act(() => {
      editor.innerHTML = 'Local edit';
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('Local edit');

    act(() => root.render(<Harness options={options({ onChange })} />));
    expect(editor.innerHTML).toBe('Local edit');

    // A different stored value is an external replacement (undo, restore, swap).
    act(() => root.render(<Harness options={options({ value: '<em>External</em>' })} />));
    expect(editor.innerHTML).toBe('<em>External</em>');
  });

  it('uses the surface read and DOM conversion boundary without flattening marks', () => {
    const onChange = vi.fn();
    act(() =>
      root.render(
        <Harness
          options={options({
            value: '<b>Name</b>',
            onChange,
            readValue: inlineHtmlFromElement,
            toDom: inlineHtmlFromStored,
            ariaLabel: 'Cell',
            multiline: false,
            tableCell: true,
            className: 'cell-class',
          })}
        />
      )
    );
    const editor = editable();

    expect(editor.innerHTML).toBe('<strong>Name</strong>');
    expect(editor.getAttribute('aria-multiline')).toBe('false');
    expect(editor.getAttribute('data-editor-table-cell')).toBe('');
    expect(editor.className).toBe('cw-inline-editor relative z-10 outline-none cell-class');

    // The read boundary normalizes the live DOM before the caller persists it.
    act(() => {
      editor.innerHTML = '<span style="color:red"><b>Erin</b></span>';
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenCalledWith('<strong>Erin</strong>');
  });

  it('exposes shortcut metadata and calls surface focus and blur hooks', () => {
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    act(() =>
      root.render(
        <Harness
          options={options({
            value: '',
            ariaKeyShortcuts: 'F10',
            onFocus,
            onBlur,
          })}
        />
      )
    );
    const editor = editable();
    expect(editor.getAttribute('aria-keyshortcuts')).toBe('F10');

    act(() => editor.dispatchEvent(new FocusEvent('focusin', { bubbles: true })));
    expect(onFocus).toHaveBeenCalledTimes(1);
    act(() => editor.dispatchEvent(new FocusEvent('focusout', { bubbles: true })));
    expect(onBlur).toHaveBeenCalledTimes(1);
  });

  it('runs onDomEdit after DOM edits but not after a controller commit', () => {
    const onChange = vi.fn();
    const onDomEdit = vi.fn();
    act(() =>
      root.render(
        <Harness
          options={options({
            value: '',
            onChange,
            onDomEdit,
            readValue: inlineHtmlFromElement,
            toDom: inlineHtmlFromStored,
          })}
        />
      )
    );
    const editor = editable();

    act(() => {
      editor.innerHTML = '<strong>Typed</strong>';
      editor.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onDomEdit).toHaveBeenCalledWith(editor);

    onDomEdit.mockClear();
    act(() => latest?.commit(editor, null));
    expect(onChange).toHaveBeenLastCalledWith('<strong>Typed</strong>', null);
    expect(onDomEdit).not.toHaveBeenCalled();
  });

  it('remembers selection on focus, gestures and blur for later toolbar commands', () => {
    const gestures = ['focus', 'keyup', 'mouseup', 'blur'] as const;
    for (const gesture of gestures) {
      act(() => root.unmount());
      root = createRoot(container);
      container.innerHTML = '';
      act(() =>
        root.render(<Harness options={options({ value: '<strong>Remember me</strong>' })} />)
      );
      const editor = editable();
      selectText(editor, 'Remember me');
      act(() => {
        if (gesture === 'focus') {
          editor.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        } else if (gesture === 'blur') {
          editor.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        } else {
          editor.dispatchEvent(new Event(gesture, { bubbles: true }));
        }
      });
      window.getSelection()?.removeAllRanges();
      expect(selectionRangeInEditor(editor)?.toString(), gesture).toBe('Remember me');
    }
  });

  it('suppresses link navigation and dropped HTML, but not ordinary clicks', () => {
    act(() =>
      root.render(
        <Harness options={options({ value: '<a href="/news">News</a> <span>copy</span>' })} />
      )
    );
    const editor = editable();
    const link = editor.querySelector('a') as HTMLAnchorElement;
    const plain = editor.querySelector('span') as HTMLSpanElement;

    let linkDefault = true;
    act(() => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      link.dispatchEvent(event);
      linkDefault = event.defaultPrevented;
    });
    expect(linkDefault).toBe(true);

    let plainDefault = true;
    act(() => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      plain.dispatchEvent(event);
      plainDefault = event.defaultPrevented;
    });
    expect(plainDefault).toBe(false);

    let dropDefault = true;
    act(() => {
      const event = new Event('drop', { bubbles: true, cancelable: true });
      editor.dispatchEvent(event);
      dropDefault = event.defaultPrevented;
    });
    expect(dropDefault).toBe(true);
  });

  it('pastes through the shared inline allowlist and one-line collapse', () => {
    const onChange = vi.fn();
    act(() =>
      root.render(
        <Harness options={options({ value: '', onChange, readValue: inlineHtmlFromElement })} />
      )
    );
    let editor = editable();
    placeCaret(editor, '', 0);

    const pasteEvent = paste(
      editor,
      '<p><b>Bold</b> <a href="javascript:alert(1)">bad</a> <a href="/news">news</a></p>',
      'Bold bad news'
    );
    expect(pasteEvent.defaultPrevented).toBe(true);
    expect(editor.innerHTML).toBe('<strong>Bold</strong> bad <a href="/news">news</a>');
    expect(onChange).toHaveBeenCalledWith('<strong>Bold</strong> bad <a href="/news">news</a>');
    // The post-paste caret is remembered for the next toolbar command.
    window.getSelection()?.removeAllRanges();
    expect(selectionRangeInEditor(editor)?.collapsed).toBe(true);

    // Empty clipboards leave the document and its value alone.
    onChange.mockClear();
    editor = editable();
    placeCaret(editor, '', 0);
    paste(editor, '', '');
    expect(onChange).not.toHaveBeenCalled();

    act(() => root.unmount());
    root = createRoot(container);
    container.innerHTML = '';
    act(() => root.render(<Harness options={options({ value: '', onChange, oneLine: true })} />));
    const cell = editable();
    placeCaret(cell, '', 0);
    paste(cell, '<p>One</p><p>Two</p>', 'One\n\nTwo');
    expect(cell.innerHTML).not.toContain('<br');
    expect(cell.innerHTML).toContain('One Two');
  });

  it('dispatches shared formatting shortcuts and leaves other chords to the browser', () => {
    const onFormatShortcut = vi.fn();
    act(() => root.render(<Harness options={options({ value: 'Text', onFormatShortcut })} />));
    const editor = editable();

    const bold = keydown(editor, 'b', { ctrlKey: true });
    expect(bold.defaultPrevented).toBe(true);
    expect(onFormatShortcut).toHaveBeenLastCalledWith('bold');

    const italic = keydown(editor, 'i', { metaKey: true });
    expect(italic.defaultPrevented).toBe(true);
    expect(onFormatShortcut).toHaveBeenLastCalledWith('italic');

    const link = keydown(editor, 'k', { ctrlKey: true });
    expect(link.defaultPrevented).toBe(true);
    expect(onFormatShortcut).toHaveBeenLastCalledWith('link');

    onFormatShortcut.mockClear();
    const shifted = keydown(editor, 'b', { ctrlKey: true, shiftKey: true });
    expect(shifted.defaultPrevented).toBe(false);
    const alt = keydown(editor, 'b', { ctrlKey: true, altKey: true });
    expect(alt.defaultPrevented).toBe(false);
    const composing = keydown(editor, 'b', { ctrlKey: true, isComposing: true });
    expect(composing.defaultPrevented).toBe(false);
    expect(onFormatShortcut).not.toHaveBeenCalled();
  });

  it('owns soft line breaks, Enter and Backspace hooks, and ignores composition', () => {
    const onChange = vi.fn();
    act(() =>
      root.render(
        <Harness options={options({ value: 'One', onChange, readValue: inlineHtmlFromElement })} />
      )
    );
    const editor = editable();
    placeCaret(editor, 'One', 3);
    const enter = keydown(editor, 'Enter');
    expect(enter.defaultPrevented).toBe(true);
    expect(editor.innerHTML).toBe('One<br>');
    expect(onChange).toHaveBeenLastCalledWith('One<br>');

    const composingEnter = keydown(editor, 'Enter', { isComposing: true });
    expect(composingEnter.defaultPrevented).toBe(false);
    expect(editor.innerHTML).toBe('One<br>');

    // A surface Enter hook replaces the line break.
    act(() => root.unmount());
    root = createRoot(container);
    container.innerHTML = '';
    const onEnter = vi.fn();
    act(() =>
      root.render(
        <Harness
          options={options({
            value: 'One',
            onChange,
            onEnter,
            readValue: inlineHtmlFromElement,
          })}
        />
      )
    );
    const hooked = editable();
    placeCaret(hooked, 'One', 3);
    const hookedEnter = keydown(hooked, 'Enter');
    expect(hookedEnter.defaultPrevented).toBe(true);
    expect(onEnter).toHaveBeenCalledWith(expect.objectContaining({ key: 'Enter' }));
    expect(hooked.innerHTML).toBe('One');

    // Backspace stays with the browser unless the surface consumes it.
    const onBackspace = vi.fn((event: ReactKeyboardEvent<HTMLDivElement>) => {
      event.preventDefault();
    });
    act(() => root.unmount());
    root = createRoot(container);
    container.innerHTML = '';
    act(() => root.render(<Harness options={options({ onBackspace })} />));
    const backspaceEditor = editable();
    const backspace = keydown(backspaceEditor, 'Backspace');
    expect(onBackspace).toHaveBeenCalledTimes(1);
    expect(backspace.defaultPrevented).toBe(true);
  });

  it('routes Tab and Shift+Tab through an optional surface handler', () => {
    const onTab = vi.fn(
      (_event: ReactKeyboardEvent<HTMLDivElement>, direction: 'forward' | 'backward') =>
        direction === 'forward'
    );
    act(() => root.render(<Harness options={options({ onTab, oneLine: true })} />));
    const editor = editable();

    const forward = keydown(editor, 'Tab');
    expect(onTab).toHaveBeenLastCalledWith(expect.anything(), 'forward');
    expect(forward.defaultPrevented).toBe(true);

    const backward = keydown(editor, 'Tab', { shiftKey: true });
    expect(onTab).toHaveBeenLastCalledWith(expect.anything(), 'backward');
    expect(backward.defaultPrevented).toBe(false);

    onTab.mockClear();
    const ctrlTab = keydown(editor, 'Tab', { ctrlKey: true });
    expect(ctrlTab.defaultPrevented).toBe(false);
    expect(onTab).not.toHaveBeenCalled();
  });
});
