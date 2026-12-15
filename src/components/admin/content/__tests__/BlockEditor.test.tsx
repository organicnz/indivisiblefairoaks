// @vitest-environment jsdom-same-realm
'use client';

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockEditor } from '@/components/admin/content/BlockEditor';
import { type Block, parseHtml, resetBlockIds, serializeBlocks, stripTags } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The editor deliberately does not render block content through React: the DOM
// is the source of truth while typing and the model is read back on `input`.
// That architecture is the whole reason a keystroke does not lose the caret,
// and it is exactly the thing a type-check cannot verify — so it is exercised
// here against a real DOM rather than assumed.
describe('BlockEditor DOM/model bridge', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    // The editor coalesces rapid keystrokes into one model update, so timers are
    // controlled here rather than waited on in real time.
    vi.useFakeTimers();
    resetBlockIds();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.useRealTimers();
  });

  /** Let the input debounce flush, then return the latest model the editor emitted. */
  const flush = (spy: ReturnType<typeof vi.fn>): Block[] => {
    act(() => {
      vi.advanceTimersByTime(200);
    });
    return spy.mock.calls.at(-1)?.[0] as Block[];
  };

  const render = (initial: Block[], onChange: (b: Block[]) => void, composeHref?: string | null) =>
    act(() => {
      root.render(<BlockEditor blocks={initial} onChange={onChange} composeHref={composeHref} />);
    });

  const editable = (index = 0) =>
    container.querySelectorAll<HTMLElement>('[contenteditable="true"]')[index];

  const typeInto = (el: HTMLElement, html: string) =>
    act(() => {
      el.innerHTML = html;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });

  const selectText = (element: HTMLElement, needle: string) => {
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
        act(() => {
          element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        });
        return;
      }
      node = walker.nextNode();
    }
    throw new Error(`No text ${needle}`);
  };

  const pressShortcut = (element: HTMLElement, key: string, init: KeyboardEventInit = {}) =>
    act(() => {
      element.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
      );
    });

  it('renders one editable element per block', () => {
    render(parseHtml('<p>One</p><p>Two</p><hr class="cw-divider" />'), vi.fn());
    // Two paragraphs; the divider renders an <hr>, not a textbox.
    expect(container.querySelectorAll('[contenteditable="true"]')).toHaveLength(2);
  });

  it('composes list items through the inline region contract', () => {
    render(parseHtml('<ul><li>One</li><li>Two</li></ul>'), vi.fn());
    const items = [...container.querySelectorAll<HTMLElement>('li[contenteditable="true"]')];
    expect(items).toHaveLength(2);
    for (const item of items) {
      expect(item.getAttribute('contenteditable')).toBe('true');
      expect(item.getAttribute('role')).toBe('textbox');
      expect(item.getAttribute('aria-multiline')).toBe('true');
    }
  });

  it('reads typed HTML back into the model', () => {
    const onChange = vi.fn();
    render(parseHtml('<p></p>'), onChange);
    typeInto(editable(), 'Join us <strong>Saturday</strong>');
    expect(flush(onChange)[0]).toMatchObject({
      type: 'paragraph',
      html: 'Join us <strong>Saturday</strong>',
    });
  });

  it('formats the selection from the shared keyboard shortcuts as discrete steps', () => {
    const onChange = vi.fn();
    render(parseHtml('<p>Civic action</p>'), onChange);
    const el = editable();
    act(() => el.focus());
    selectText(el, 'Civic');

    pressShortcut(el, 'b', { ctrlKey: true });
    expect(el.innerHTML).toBe('<strong>Civic</strong> action');
    expect(el.querySelector('b')).toBeNull();
    expect(flush(onChange)[0]).toMatchObject({
      type: 'paragraph',
      html: '<strong>Civic</strong> action',
    });
    expect(onChange.mock.calls.at(-1)?.[1]).toBeNull();

    // The shared Range engine selected the wrapped run, so a second chord
    // nests the next mark instead of flattening or replacing the first.
    pressShortcut(el, 'i', { metaKey: true });
    pressShortcut(el, 'u', { ctrlKey: true });
    expect(el.innerHTML).toBe('<strong><em><u>Civic</u></em></strong> action');
  });

  it('keeps rapid shortcuts when earlier edits are still waiting to commit', () => {
    const seen: Array<{ blocks: Block[]; intent: string | null | undefined }> = [];
    function Harness() {
      const [blocks, setBlocks] = useState<Block[]>(() => parseHtml('<p></p>'));
      return (
        <BlockEditor
          blocks={blocks}
          onChange={(next, intent) => {
            seen.push({ blocks: next, intent });
            setBlocks(next);
          }}
        />
      );
    }
    act(() => root.render(<Harness />));
    const el = editable();
    act(() => el.focus());
    typeInto(el, 'Civic action');
    selectText(el, 'Civic');

    // No debounce tick between steps: each shortcut flushes the previous model
    // update and mutates the DOM in one keydown, so the render from that flush
    // must not overwrite the mark the shortcut just made.
    pressShortcut(el, 'b', { ctrlKey: true });
    expect(el.innerHTML).toBe('<strong>Civic</strong> action');
    pressShortcut(el, 'i', { metaKey: true });
    expect(el.innerHTML).toBe('<strong><em>Civic</em></strong> action');
    pressShortcut(el, 'u', { ctrlKey: true });
    expect(el.innerHTML).toBe('<strong><em><u>Civic</u></em></strong> action');
    expect(window.getSelection()?.toString()).toBe('Civic');

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(seen.at(-1)?.blocks[0]).toMatchObject({
      type: 'paragraph',
      html: '<strong><em><u>Civic</u></em></strong> action',
    });
    expect(seen.at(-1)?.intent).toBeNull();
  });

  it('leaves shifted formatting chords to the browser', () => {
    const onChange = vi.fn();
    render(parseHtml('<p>Civic action</p>'), onChange);
    const el = editable();
    act(() => el.focus());
    selectText(el, 'Civic');

    pressShortcut(el, 'b', { ctrlKey: true, shiftKey: true });
    pressShortcut(el, 'i', { ctrlKey: true, altKey: true });

    expect(el.innerHTML).toBe('Civic action');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not push an unchanged value upstream', () => {
    // A model round trip happens on every keystroke. If it re-emitted the same
    // HTML, every character typed would create a revision in the database.
    const onChange = vi.fn();
    const blocks = parseHtml('<p>Already here</p>');
    render(blocks, onChange);
    typeInto(editable(), 'Already here');
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it('leaves the DOM untouched when the model echoes back the same HTML', () => {
    const blocks = parseHtml('<p>Stable</p>');
    render(blocks, vi.fn());
    const el = editable();
    el.innerHTML = 'Stable';
    act(() => {
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // The re-render must not replace innerHTML on the element being typed into.
    expect(editable().innerHTML).toBe('Stable');
  });

  it('inserts an emoji at the caret through the shared toolbar picker', () => {
    const onChange = vi.fn();
    render(parseHtml('<p>Hello</p>'), onChange);
    const el = editable();
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    act(() => {
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });

    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="Insert emoji"]');
    if (!trigger) throw new Error('expected the block emoji trigger');
    act(() => trigger.click());
    const option = document.querySelector<HTMLButtonElement>(
      '[data-emoji-option][aria-label="grinning face emoji"]'
    );
    if (!option) throw new Error('expected the shared emoji picker');
    act(() => option.click());

    expect(flush(onChange)[0]).toMatchObject({ type: 'paragraph', html: 'Hello😀' });
  });

  it('adds a paragraph when Enter is pressed', () => {
    const onChange = vi.fn();
    render(parseHtml('<p>First</p>'), onChange);
    act(() => {
      editable().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last).toHaveLength(2);
    expect(last[1]).toMatchObject({ type: 'paragraph', html: '' });
  });

  it('deletes an empty paragraph on Backspace', () => {
    const onChange = vi.fn();
    render(parseHtml('<p>Keep</p><p></p>'), onChange);
    act(() => {
      editable(1).dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true })
      );
    });
    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last).toHaveLength(1);
  });

  it('never deletes the last remaining block', () => {
    const onChange = vi.fn();
    render(parseHtml('<p></p>'), onChange);
    act(() => {
      editable().dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true })
      );
    });
    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last).toHaveLength(1);
    expect(last[0].type).toBe('paragraph');
  });

  it('offers every block in the type menu, not just the current one', () => {
    render(parseHtml('<p>x</p>'), vi.fn());
    // The menu is collapsed, so only the current block's label is present.
    const toggle = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.trim().startsWith('Text')
    ) as HTMLButtonElement;
    expect(toggle).toBeDefined();
    act(() => {
      toggle.click();
    });
    const labels = [...container.querySelectorAll('button')].map((b) => b.textContent?.trim());
    // The slash menu is keyboard-only in practice, so the type menu has to carry
    // every block kind or half the vocabulary is undiscoverable.
    for (const expected of [
      'Text',
      'Heading',
      'Bulleted list',
      'Numbered list',
      'Quote',
      'Callout',
      'Call to action',
      'Image',
      'Table',
      'Code',
      'Divider',
    ]) {
      expect(labels.some((l) => l?.startsWith(expected))).toBe(true);
    }
  });

  it('converts a block through the type menu, keeping the author’s text', () => {
    const onChange = vi.fn();
    render(parseHtml('<p>Become a quote</p>'), onChange);
    const typeButton = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.trim().startsWith('Text')
    );
    act(() => {
      typeButton?.click();
    });
    const quoteButton = [...container.querySelectorAll('button')].find((b) =>
      b.textContent?.trim().startsWith('Quote')
    );
    act(() => {
      quoteButton?.click();
    });
    expect(flush(onChange)[0]).toMatchObject({ type: 'quote', html: 'Become a quote' });
  });

  it('exposes reorder, duplicate and delete for each block', () => {
    render(parseHtml('<p>Only</p>'), vi.fn());
    const names = [...container.querySelectorAll('button')].map(
      (b) => b.getAttribute('aria-label') ?? ''
    );
    expect(names).toContain('Move block up');
    expect(names).toContain('Move block down');
    expect(names).toContain('Duplicate block');
    expect(names).toContain('Delete block');
  });

  it('confirms block deletion before removing', () => {
    const onChange = vi.fn();
    render(parseHtml('<p>First</p><p>Second</p>'), onChange);
    const deleteBtn = [...container.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === 'Delete block'
    ) as HTMLButtonElement;
    expect(deleteBtn).toBeDefined();

    // Clicking initial Delete button enters confirmation mode
    act(() => {
      deleteBtn.click();
    });
    expect(container.textContent).toContain('Delete Text?');

    // Confirm button removes the block
    const confirmBtn = [...container.querySelectorAll('button')].find(
      (b) => b.textContent === 'Delete'
    ) as HTMLButtonElement;
    expect(confirmBtn).toBeDefined();
    act(() => {
      confirmBtn.click();
    });
    expect(flush(onChange)[0]).toMatchObject({ type: 'paragraph', html: 'Second' });
  });

  it('disables moving the first block up and the last block down', () => {
    render(parseHtml('<p>One</p><p>Two</p>'), vi.fn());
    const up = [...container.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === 'Move block up'
    ) as HTMLButtonElement;
    const down = [...container.querySelectorAll('button')].filter(
      (b) => b.getAttribute('aria-label') === 'Move block down'
    ) as HTMLButtonElement[];
    expect(up.disabled).toBe(true);
    expect(down[0].disabled).toBe(false);
    expect(down[1].disabled).toBe(true);
  });

  it('gives a duplicated block a fresh id so the two do not share a DOM node', () => {
    const onChange = vi.fn();
    render(parseHtml('<p>Original</p>'), onChange);
    const dup = [...container.querySelectorAll('button')].find(
      (b) => b.getAttribute('aria-label') === 'Duplicate block'
    );
    act(() => {
      dup?.click();
    });
    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last).toHaveLength(2);
    expect(last[0].id).not.toBe(last[1].id);
  });

  it('adds a list item on Enter inside a list', () => {
    const onChange = vi.fn();
    render(parseHtml('<ul class="cw-list cw-list--bullet"><li>One</li></ul>'), onChange);
    // Scope to the block's own list: each block wrapper is itself an <li>, so a
    // bare `li` selector would match the wrapper rather than the list item.
    const li = container.querySelector('.cw-list li') as HTMLElement;
    expect(li).not.toBeNull();
    act(() => {
      li.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });
    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last[0]).toMatchObject({ type: 'bulletList', items: ['One', ''] });
  });

  it('renders a row as a layout with an editor entry point, not a convertible text block', () => {
    const onChange = vi.fn();
    const rowBody =
      '<div class="cw-row cw-row--2">' +
      '<div class="cw-column"><h2 class="cw cw--h2">Agenda</h2><p>Doors at nine.</p></div>' +
      '<div class="cw-column"><p>Right copy</p></div>' +
      '</div>';

    render(parseHtml(rowBody), onChange, '/compose/42');

    const rowCard = container.querySelector('[data-block-type="row"]');
    expect(rowCard?.textContent).toContain('Row · 2 columns');
    expect(rowCard?.textContent).toContain('Column 1');
    expect(rowCard?.textContent).toContain('Doors at nine.');
    expect(rowCard?.textContent).toContain('Right copy');
    // A row is not a leaf, so it has no editable node and no type/insert menu.
    expect(container.querySelector('[contenteditable="true"]')).toBeNull();
    expect(rowCard?.querySelector('[aria-label="Insert or change block"]')).toBeNull();
    expect(rowCard?.querySelector('[aria-expanded]')).toBeNull();
    expect(rowCard?.querySelector('a[href="/compose/42"]')?.textContent).toContain(
      'Edit in Composer'
    );
    expect(rowCard?.querySelector('button[aria-label^="Edit row"]')).not.toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('names an empty column rather than rendering a bare frame', () => {
    render(parseHtml('<div class="cw-row cw-row--1"><div class="cw-column"></div></div>'), vi.fn());
    expect(container.textContent).toContain('Row · 1 column');
    expect(container.textContent).toContain('Empty column');
    expect(container.textContent).toContain('Edit its columns and nested blocks here.');
    expect(container.querySelector('button[aria-label^="Edit row"]')).not.toBeNull();
  });

  it('duplicates a row with fresh column and leaf ids, keeping the layout serializable', () => {
    const onChange = vi.fn();
    const rowBody =
      '<div class="cw-row cw-row--2">' +
      '<div class="cw-column"><h2 class="cw cw--h2">Agenda</h2><p>Doors at nine.</p></div>' +
      '<div class="cw-column"><p>Right copy</p></div>' +
      '</div>';

    render(parseHtml(rowBody), onChange);
    const duplicate = container.querySelector(
      '[aria-label="Duplicate block"]'
    ) as HTMLButtonElement;
    act(() => {
      duplicate.click();
    });

    const last = onChange.mock.calls.at(-1)?.[0] as Block[];
    expect(last).toHaveLength(2);
    const [first, second] = last;
    if (first.type !== 'row' || second.type !== 'row') throw new Error('expected two rows');
    expect(second.id).not.toBe(first.id);
    expect(second.columns[0].id).not.toBe(first.columns[0].id);
    expect(second.columns[0].blocks[0].id).not.toBe(first.columns[0].blocks[0].id);
    expect(serializeBlocks(last)).toBe(`${rowBody}${rowBody}`);
  });

  it('renders an unsupported block read-only with its original markup', () => {
    render(parseHtml('<dl><dt>Term</dt><dd>Definition</dd></dl>'), vi.fn());
    expect(container.textContent).toContain('Unsupported markup');
    expect(container.querySelector('[contenteditable="true"]')).toBeNull();
    expect(container.querySelector('pre')?.textContent).toContain('<dt>Term</dt>');
  });

  it('keeps the whole document serializable after every edit', () => {
    const onChange = vi.fn();
    const initial = parseHtml('<p>Alpha</p><p>Beta</p>');
    render(initial, onChange);
    typeInto(editable(1), 'Beta <em>italic</em>');
    const html = serializeBlocks(flush(onChange));
    expect(html).toContain('Beta <em>italic</em>');
    expect(stripTags(html)).toContain('Alpha');
  });
});
