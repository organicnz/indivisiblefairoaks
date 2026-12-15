'use client';

// @vitest-environment jsdom-same-realm
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockEditor } from '@/components/admin/content/BlockEditor';
import { type Block, parseHtml, resetBlockIds } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LIST_HTML = '<ul><li>Vote</li><li>Organize</li></ul>';

const selectText = (element: HTMLElement, needle: string) => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const index = node.textContent?.indexOf(needle) ?? -1;
    if (index >= 0) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + needle.length);
      act(() => {
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });
      return;
    }
    node = walker.nextNode();
  }
  throw new Error(`No text ${needle}`);
};

const setNativeValue = (input: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
};

const placeCaret = (element: HTMLElement, offset: number) => {
  act(() => {
    element.focus();
    const range = document.createRange();
    const text = element.firstChild;
    if (text?.nodeType === Node.TEXT_NODE) {
      range.setStart(text, Math.min(offset, text.textContent?.length ?? 0));
      range.setEnd(text, Math.min(offset, text.textContent?.length ?? 0));
    } else {
      range.selectNodeContents(element);
      range.collapse(true);
    }
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
};

const press = (element: HTMLElement, key: string) => {
  act(() => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  });
};

describe('BlockEditor list inline editing', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetBlockIds();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    document.body.innerHTML = '';
    window.getSelection()?.removeAllRanges();
    vi.restoreAllMocks();
  });

  const render = (html = LIST_HTML, onChange = vi.fn()) => {
    act(() => {
      root.render(<BlockEditor blocks={parseHtml(html)} onChange={onChange} />);
    });
    return onChange;
  };

  /** A controlled editor whose parent keeps the blocks, like the real one. */
  const renderStateful = (html = LIST_HTML) => {
    const onChange = vi.fn();
    function Harness() {
      const [blocks, setBlocks] = useState(() => parseHtml(html));
      return (
        <BlockEditor
          blocks={blocks}
          onChange={(next, intent) => {
            onChange(next, intent);
            setBlocks(next);
          }}
        />
      );
    }
    act(() => {
      root.render(<Harness />);
    });
    return onChange;
  };

  const items = () => [
    ...container.querySelectorAll<HTMLElement>('.cw-list > li[contenteditable="true"]'),
  ];

  const toolbarButton = (label: string) =>
    [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.getAttribute('aria-label') === label
    );

  const linkToggleButton = () => toolbarButton('Insert link') ?? toolbarButton('Edit link');

  const openLinkEditor = () => {
    act(() => {
      linkToggleButton()?.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      );
    });
    return container.querySelector<HTMLInputElement>('input[aria-label="Link URL"]');
  };

  const applyLink = (input: HTMLInputElement, href: string) => {
    act(() => setNativeValue(input, href));
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
  };

  it('renders the stored items and gives the list the same inline toolbar as a textual block', () => {
    render();
    expect(items()).toHaveLength(2);
    expect(items().map((item) => item.innerHTML)).toEqual(['Vote', 'Organize']);
    for (const label of [
      'Bold',
      'Italic',
      'Underline',
      'Strikethrough',
      'Inline Code',
      'Highlight',
      'Clear formatting',
      'Insert link',
    ]) {
      expect(toolbarButton(label)).toBeDefined();
    }
  });

  it('applies an inline mark to the selected item, not the first one', () => {
    const onChange = render();
    const second = items()[1];
    selectText(second, 'Organize');
    const bold = toolbarButton('Bold') as HTMLButtonElement;

    act(() => {
      bold.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    });

    expect(second.innerHTML).toBe('<strong>Organize</strong>');
    expect(document.activeElement).toBe(second);
    expect(window.getSelection()?.toString()).toBe('Organize');
    // A list toolbar command is a discrete step, never merged with typing.
    expect(onChange.mock.calls.at(-1)?.[1]).toBeNull();
  });

  it('applies highlight, inline code and clear formatting to the selected list item', () => {
    const onChange = render();
    const second = items()[1];

    const apply = (label: string) => {
      selectText(second, 'Organize');
      const control = toolbarButton(label);
      if (!control) throw new Error(`No ${label} toolbar button`);
      act(() => {
        control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      });
    };

    apply('Highlight');
    expect(second.innerHTML).toBe('<mark>Organize</mark>');
    apply('Inline Code');
    expect(second.innerHTML).toBe('<mark><code>Organize</code></mark>');
    apply('Clear formatting');
    expect(second.innerHTML).toBe('Organize');

    const last = onChange.mock.calls.at(-1);
    expect(last?.[1]).toBeNull();
    expect(last?.[0][0]).toMatchObject({ type: 'bulletList', items: ['Vote', 'Organize'] });
  });

  it('formats the selected list item from the keyboard as a discrete step', () => {
    const onChange = render();
    const second = items()[1];
    selectText(second, 'Organize');

    act(() => {
      second.dispatchEvent(
        new KeyboardEvent('keydown', {
          key: 'i',
          metaKey: true,
          bubbles: true,
          cancelable: true,
        })
      );
    });

    expect(second.innerHTML).toBe('<em>Organize</em>');
    expect(items()[0].innerHTML).toBe('Vote');
    expect(onChange.mock.calls.at(-1)?.[1]).toBeNull();
    expect(onChange.mock.calls.at(-1)?.[0][0]).toMatchObject({
      type: 'bulletList',
      items: ['Vote', '<em>Organize</em>'],
    });
  });

  it('inserts an emoji into a list item as a discrete null-intent step', () => {
    const onChange = render();
    const second = items()[1];
    placeCaret(second, 'Organize'.length);

    const trigger = toolbarButton('Insert emoji');
    if (!trigger) throw new Error('expected the list emoji trigger');
    act(() => trigger.click());
    const option = document.querySelector<HTMLButtonElement>(
      '[data-emoji-option][aria-label="grinning face emoji"]'
    );
    if (!option) throw new Error('expected the shared emoji picker');
    act(() => option.click());

    expect(second.innerHTML).toBe('Organize😀');
    const last = onChange.mock.calls.at(-1);
    expect(last?.[1]).toBeNull();
    expect(last?.[0][0]).toMatchObject({ type: 'bulletList', items: ['Vote', 'Organize😀'] });
  });

  it('inserts a link into one item and leaves the rest of the list alone', () => {
    const onChange = render();
    selectText(items()[1], 'Organize');

    const input = openLinkEditor();
    if (!input) throw new Error('expected the list link editor');
    applyLink(input, '/events');

    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last[0]).toMatchObject({
      type: 'bulletList',
      items: ['Vote', '<a href="/events">Organize</a>'],
    });
    expect(items()[0].innerHTML).toBe('Vote');
    expect(items()[1].innerHTML).toBe('<a href="/events">Organize</a>');
    expect(container.querySelector('input[aria-label="Link URL"]')).toBeNull();
  });

  it('prefills and updates a link that is already inside a list item', () => {
    const onChange = render('<ul><li>Read <a href="/events">events</a></li></ul>');
    selectText(items()[0], 'events');

    const input = openLinkEditor();
    if (!input) throw new Error('expected the list link editor');
    expect(input.value).toBe('/events');

    applyLink(input, '/news');

    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last[0]).toMatchObject({
      type: 'bulletList',
      items: ['Read <a href="/news">events</a>'],
    });
  });

  it('removes a link from one item without deleting its words', () => {
    const onChange = render('<ul><li>Read <a href="/events">events</a></li></ul>');
    selectText(items()[0], 'events');

    const input = openLinkEditor();
    if (!input) throw new Error('expected the list link editor');
    const remove = [...container.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.getAttribute('aria-label') === 'Remove link'
    );
    act(() => remove?.click());

    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last[0]).toMatchObject({ type: 'bulletList', items: ['Read events'] });
    expect(items()[0].querySelector('a')).toBeNull();
  });

  it('splits the current item at the caret and focuses the new item', () => {
    const onChange = renderStateful('<ul><li>Alpha</li><li>Beta</li></ul>');
    placeCaret(items()[0], 2);
    press(items()[0], 'Enter');

    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last[0]).toMatchObject({ type: 'bulletList', items: ['Al', 'pha', 'Beta'] });
    expect(items().map((item) => item.textContent)).toEqual(['Al', 'pha', 'Beta']);
    expect(document.activeElement).toBe(items()[1]);
  });

  it('exits the list on Enter in the last empty item and focuses the paragraph', () => {
    const onChange = renderStateful('<ul><li>Alpha</li><li></li></ul>');
    placeCaret(items()[1], 0);
    press(items()[1], 'Enter');

    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last).toHaveLength(2);
    expect(last[0]).toMatchObject({ type: 'bulletList', items: ['Alpha'] });
    expect(last[1]).toMatchObject({ type: 'paragraph' });
    expect(container.querySelectorAll('.cw-list > li')).toHaveLength(1);
    expect(document.activeElement?.tagName).toBe('P');
  });

  it('removes an empty item on Backspace and focuses the previous item', () => {
    const onChange = renderStateful('<ul><li>Alpha</li><li></li></ul>');
    placeCaret(items()[1], 0);
    press(items()[1], 'Backspace');

    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last[0]).toMatchObject({ type: 'bulletList', items: ['Alpha'] });
    expect(document.activeElement).toBe(items()[0]);
  });

  it('refuses the list link editor when the live caret is in another block', () => {
    render('<ul><li>Vote</li></ul><p>Other</p>');
    placeCaret(items()[0], 2);
    placeCaret(container.querySelector<HTMLElement>('p[contenteditable="true"]') as HTMLElement, 0);

    act(() => {
      linkToggleButton()?.dispatchEvent(
        new MouseEvent('mousedown', { bubbles: true, cancelable: true })
      );
    });

    expect(container.querySelector('input[aria-label="Link URL"]')).toBeNull();
    expect(container.textContent).toContain('Place the cursor in this block to add a link.');
  });

  it('returns focus and the selection to the item when the link editor is cancelled', () => {
    render('<ul><li>Read <a href="/events">events</a></li></ul>');
    const first = items()[0];
    first.tabIndex = 0;
    selectText(first, 'events');

    const input = openLinkEditor();
    if (!input) throw new Error('expected the list link editor');
    act(() => {
      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      );
    });

    expect(container.querySelector('input[aria-label="Link URL"]')).toBeNull();
    expect(document.activeElement).toBe(first);
    expect(window.getSelection()?.toString()).toBe('events');
  });
});
