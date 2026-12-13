// @vitest-environment jsdom-same-realm
'use client';

import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockEditor } from '@/components/admin/content/BlockEditor';
import { type Block, parseHtml, resetBlockIds } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** A clipboard event React can read, without a real DataTransfer. */
const clipboardPaste = (html: string, text: string) => {
  const event = new Event('paste', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      getData: (type: string) => (type === 'text/html' ? html : text),
    },
  });
  return event;
};

const editableAt = (container: HTMLElement, index: number) => {
  const element = container.querySelectorAll<HTMLElement>('[contenteditable="true"]')[index];
  if (!element) throw new Error(`expected editable ${index}`);
  return element;
};

const placeCaret = (element: HTMLElement, offset: number) => {
  element.focus();
  const text = element.firstChild;
  const range = document.createRange();
  if (text?.nodeType === Node.TEXT_NODE) {
    range.setStart(text, Math.min(offset, text.textContent?.length ?? 0));
  } else {
    range.selectNodeContents(element);
  }
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
};

const placeCaretInText = (element: HTMLElement, needle: string, offset: number) => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode();
  while (node) {
    const index = node.textContent?.indexOf(needle) ?? -1;
    if (index >= 0) {
      const range = document.createRange();
      range.setStart(node, index + offset);
      range.collapse(true);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      return;
    }
    node = walker.nextNode();
  }
  throw new Error(`expected to find "${needle}"`);
};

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
      return;
    }
    node = walker.nextNode();
  }
  throw new Error(`expected to find "${needle}"`);
};

const shape = (blocks: Block[]) =>
  blocks.map((block) =>
    block.type === 'paragraph' || block.type === 'heading' || block.type === 'quote'
      ? block.html
      : block.type
  );

describe('BlockEditor clipboard paste', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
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
    vi.useRealTimers();
  });

  const render = (html: string) => {
    const onChange = vi.fn();
    function Harness() {
      const [blocks, setBlocks] = useState<Block[]>(() => parseHtml(html));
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

  const lastBlocks = (onChange: ReturnType<typeof vi.fn>) =>
    onChange.mock.calls.at(-1)?.[0] as Block[];

  /** The inline path commits on the same debounce as typing. */
  const flush = (onChange: ReturnType<typeof vi.fn>) => {
    act(() => {
      vi.advanceTimersByTime(300);
    });
    return lastBlocks(onChange);
  };

  it('turns a multi-block paste into blocks and focuses the last one', () => {
    const onChange = render('<p>Intro</p>');
    const editor = editableAt(container, 0);
    placeCaret(editor, 5);

    act(() => {
      editor.dispatchEvent(clipboardPaste('<p>First</p><p>Second</p>', 'First\n\nSecond'));
    });

    const blocks = lastBlocks(onChange);
    expect(blocks).toHaveLength(3);
    expect(shape(blocks)).toEqual(['Intro', 'First', 'Second']);
    expect(editableAt(container, 2).textContent).toBe('Second');
    expect(document.activeElement).toBe(editableAt(container, 2));
  });

  it('replaces the selected words instead of resurrecting them', () => {
    const onChange = render('<p>Alpha Beta</p>');
    const editor = editableAt(container, 0);
    selectText(editor, 'Beta');

    act(() => {
      editor.dispatchEvent(clipboardPaste('<p>Two</p><p>Three</p>', 'Two\n\nThree'));
    });

    expect(shape(lastBlocks(onChange))).toEqual(['Alpha ', 'Two', 'Three']);
  });

  it('splits at the caret and keeps the words after it in their own block', () => {
    const onChange = render('<p>AlphaBeta</p>');
    const editor = editableAt(container, 0);
    placeCaret(editor, 5);

    act(() => {
      editor.dispatchEvent(clipboardPaste('<h2>Heading</h2>', 'Heading'));
    });

    const blocks = lastBlocks(onChange);
    expect(blocks).toHaveLength(3);
    expect(shape(blocks)).toEqual(['Alpha', 'Heading', 'Beta']);
    expect(blocks[1]).toMatchObject({ type: 'heading', level: 2 });
  });

  it('keeps a single pasted paragraph inline with its marks and no style', () => {
    const onChange = render('<p></p>');

    act(() => {
      editableAt(container, 0).dispatchEvent(
        clipboardPaste(
          '<p style="color:red">New <b>bold</b> <a href="https://example.org">out</a></p>',
          'New bold out'
        )
      );
    });

    const blocks = flush(onChange);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: 'paragraph',
      html: 'New <strong>bold</strong> out',
    });
  });

  it('pastes a heading as one inline run, not a nested block', () => {
    const onChange = render('<h2>Title</h2>');
    const editor = editableAt(container, 0);
    placeCaret(editor, 5);

    act(() => {
      editor.dispatchEvent(clipboardPaste('<p>One</p><p>Two</p>', 'One\n\nTwo'));
    });

    const blocks = flush(onChange);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: 'heading', html: 'TitleOne<br><br>Two' });
  });

  it('keeps a paste inside a list item as inline content', () => {
    const onChange = render('<ul><li>One</li></ul>');
    const item = container.querySelector<HTMLElement>('li[contenteditable="true"]');
    if (!item) throw new Error('expected a list item');
    placeCaret(item, 3);

    act(() => {
      item.dispatchEvent(clipboardPaste('<p>Two</p><p>Three</p>', 'Two\n\nThree'));
    });

    const blocks = flush(onChange);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: 'bulletList',
      items: ['OneTwo<br><br>Three'],
    });
    expect(item.querySelector('p')).toBeNull();
  });

  it('does not nest a pasted link inside a heading link at the caret', () => {
    const onChange = render('<h2>Read <a href="/guide">the guide</a></h2>');
    const editor = editableAt(container, 0);
    placeCaretInText(editor, 'the guide', 3);

    act(() => {
      editor.dispatchEvent(
        clipboardPaste(
          '<p>Visit <a href="https://indivisible.org/events">events</a></p>',
          'Visit events'
        )
      );
    });

    const blocks = flush(onChange);
    expect(blocks).toHaveLength(1);
    const html = blocks[0]?.type === 'heading' ? blocks[0].html : '';
    expect(html).toContain('Visit events');
    // The heading keeps its own link; the pasted destination was not nested.
    expect(html.match(/<a /g)).toHaveLength(1);
    expect(html).not.toContain('indivisible.org');
  });

  it('drops a script and an untrusted destination from a paragraph paste', () => {
    const onChange = render('<p></p>');

    act(() => {
      editableAt(container, 0).dispatchEvent(
        clipboardPaste(
          '<p>Read <a href="https://example.org/x">this</a><script>bad()</script></p>',
          'Read this'
        )
      );
    });

    const blocks = flush(onChange);
    expect(blocks[0]).toMatchObject({ type: 'paragraph', html: 'Read this' });
    expect(JSON.stringify(blocks)).not.toContain('script');
    expect(JSON.stringify(blocks)).not.toContain('example.org');
  });

  it('leaves the caret in a new paragraph when the paste ends in a divider', () => {
    const onChange = render('<p>Intro</p>');
    const editor = editableAt(container, 0);
    placeCaret(editor, 5);

    act(() => {
      editor.dispatchEvent(clipboardPaste('<p>First</p><hr>', 'First'));
    });

    const blocks = lastBlocks(onChange);
    expect(blocks).toHaveLength(4);
    expect(blocks[2]).toMatchObject({ type: 'divider' });
    expect(blocks[3]).toMatchObject({ type: 'paragraph', html: '' });
    // The divider has no editable, so the caret lands in the paragraph after it.
    expect(document.activeElement).toBe(editableAt(container, 2));
  });

  it('turns an image inside a pasted paragraph into an image block', () => {
    const onChange = render('<p></p>');

    act(() => {
      editableAt(container, 0).dispatchEvent(
        clipboardPaste('<p>Photo <img src="https://i0.wp.com/x.png" alt="Rally"> caption</p>', '')
      );
    });

    const blocks = lastBlocks(onChange);
    expect(blocks.map((block) => block.type)).toEqual(['paragraph', 'image', 'paragraph']);
    expect(blocks[1]).toMatchObject({
      type: 'image',
      src: 'https://i0.wp.com/x.png',
      alt: 'Rally',
    });
    expect(document.activeElement).toBe(editableAt(container, 1));
  });

  it('splits a plain-text paste on blank lines', () => {
    const onChange = render('<p>Intro</p>');
    const editor = editableAt(container, 0);
    placeCaret(editor, 5);

    act(() => {
      editor.dispatchEvent(clipboardPaste('', 'One\n\nTwo'));
    });

    expect(shape(lastBlocks(onChange))).toEqual(['Intro', 'One', 'Two']);
  });

  /*
   * Markdown arrives as the clipboard's plain-text form, because that is what
   * a Markdown source writes. These drive the real paste event through the
   * editor rather than calling the converter: the event dispatch, the block
   * split, the model transition and the re-render are the parts a converter
   * test cannot prove.
   */
  it('turns a Markdown paste into headings, lists, a quote, code and a divider', () => {
    // An empty target is replaced rather than kept, so the paste is the whole
    // document and every type below comes from the Markdown.
    const onChange = render('<p></p>');
    const editor = editableAt(container, 0);
    placeCaret(editor, 0);

    const markdown = [
      '# Page title',
      '',
      'Read **bold**, *italic*, `code` and [news](/news).',
      '',
      '### Section',
      '',
      '- One',
      '- Two',
      '',
      '> Quoted',
      '',
      '```ts',
      'const x = 1;',
      '```',
      '',
      '---',
    ].join('\n');

    act(() => {
      editor.dispatchEvent(clipboardPaste('', markdown));
    });

    const blocks = lastBlocks(onChange);
    expect(blocks.map((block) => block.type)).toEqual([
      'heading',
      'paragraph',
      'heading',
      'bulletList',
      'quote',
      'code',
      'divider',
      'paragraph',
    ]);
    expect(blocks[0]).toMatchObject({ type: 'heading', level: 2, html: 'Page title' });
    expect(blocks[1]).toMatchObject({
      type: 'paragraph',
      html:
        'Read <strong>bold</strong>, <em>italic</em>, <code>code</code> and ' +
        '<a href="/news">news</a>.',
    });
    expect(blocks[2]).toMatchObject({ type: 'heading', level: 3, html: 'Section' });
    expect(blocks[3]).toMatchObject({ type: 'bulletList', items: ['One', 'Two'] });
    expect(blocks[4]).toMatchObject({ type: 'quote', html: 'Quoted' });
    expect(blocks[5]).toMatchObject({ type: 'code', text: 'const x = 1;' });
    // The divider has no editable, so the caret is in the trailing paragraph.
    expect(blocks[7]).toMatchObject({ type: 'paragraph', html: '' });
    const editables = container.querySelectorAll<HTMLElement>('[contenteditable="true"]');
    expect(editables[editables.length - 1]?.textContent).toBe('');
  });

  it('keeps a Markdown paste inside a heading as one inline run', () => {
    const onChange = render('<h2>Title</h2>');
    const editor = editableAt(container, 0);
    placeCaret(editor, 5);

    act(() => {
      editor.dispatchEvent(clipboardPaste('', '**Bold** and [news](/news)'));
    });

    const blocks = flush(onChange);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({
      type: 'heading',
      html: 'Title<strong>Bold</strong> and <a href="/news">news</a>',
    });
  });

  it('does not emit a Markdown link to an untrusted destination', () => {
    const onChange = render('<p>Note: </p>');
    const editor = editableAt(container, 0);
    placeCaret(editor, 6);

    act(() => {
      editor.dispatchEvent(clipboardPaste('', 'Read [this](https://example.org/x) now'));
    });

    const blocks = flush(onChange);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]).toMatchObject({ type: 'paragraph', html: 'Note: Read this now' });
    expect(JSON.stringify(blocks)).not.toContain('example.org');
    expect(editor.querySelector('a')).toBeNull();
  });

  it('leaves prose with a hash or a star as prose', () => {
    const onChange = render('<p>Intro</p>');
    const editor = editableAt(container, 0);
    placeCaret(editor, 5);

    act(() => {
      editor.dispatchEvent(clipboardPaste('', 'Plan #1 and 2 * 3 stars\n\nSecond paragraph'));
    });

    const blocks = lastBlocks(onChange);
    expect(shape(blocks)).toEqual(['Intro', 'Plan #1 and 2 * 3 stars', 'Second paragraph']);
    expect(JSON.stringify(blocks)).not.toContain('<em>');
  });
});
