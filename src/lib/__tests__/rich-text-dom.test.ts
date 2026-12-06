// @vitest-environment jsdom-same-realm
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  anchorAtRange,
  currentLinkHref,
  insertLinkAtSelection,
  placeCaretAtEnd,
  rememberSelection,
  selectionRangeInEditor,
  unlinkSelection,
  unwrapElement,
} from '@/lib/rich-text-dom';

describe('rich-text DOM selection and links', () => {
  let editor: HTMLDivElement;

  beforeEach(() => {
    editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    document.body.appendChild(editor);
  });

  afterEach(() => {
    window.getSelection()?.removeAllRanges();
    editor.remove();
  });

  const rangeIn = (node: Node, start: number, end = start) => {
    const range = document.createRange();
    range.setStart(node, start);
    range.setEnd(node, end);
    return range;
  };

  const select = (range: Range) => {
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  };

  const textNode = (match: string): Text => {
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      if (node.textContent?.includes(match)) return node as Text;
      node = walker.nextNode();
    }
    throw new Error(`No text node containing ${match}`);
  };

  it('reads the href of the link under a caret, and nothing outside one', () => {
    editor.innerHTML = 'Read <a href="/events">events</a> now';
    expect(currentLinkHref(editor, rangeIn(textNode('events'), 2))).toBe('/events');
    expect(currentLinkHref(editor, rangeIn(textNode('Read '), 1))).toBe('');
  });

  it('falls back to the live selection when no captured range is passed', () => {
    editor.innerHTML = 'Read <a href="/events">events</a> now';
    select(rangeIn(textNode('events'), 1));
    expect(currentLinkHref(editor, null)).toBe('/events');
  });

  it('wraps the selected words and keeps the text', () => {
    editor.innerHTML = 'Join us Saturday';
    const text = textNode('Join us Saturday');
    select(rangeIn(text, 8, 16));
    insertLinkAtSelection(editor, '/events', rangeIn(text, 8, 16));

    expect(editor.innerHTML).toBe('Join us <a href="/events">Saturday</a>');
    expect(editor.querySelector('a')?.textContent).toBe('Saturday');
  });

  it('updates an existing anchor in place rather than nesting a second one', () => {
    editor.innerHTML = 'Read <a href="/events">events</a> now';
    const anchor = editor.querySelector('a') as HTMLAnchorElement;

    insertLinkAtSelection(editor, '/news', rangeIn(textNode('events'), 1));

    expect(editor.querySelectorAll('a')).toHaveLength(1);
    expect(anchor.getAttribute('href')).toBe('/news');
    expect(editor.innerHTML).toBe('Read <a href="/news">events</a> now');
  });

  it('uses the href as its own text when the caret is collapsed', () => {
    editor.innerHTML = 'Read ';
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);

    insertLinkAtSelection(editor, '/events', range);

    expect(editor.innerHTML).toBe('Read <a href="/events">/events</a>');
  });

  it('ignores a captured range that no longer belongs to the document', () => {
    editor.innerHTML = 'Read ';
    const detached = document.createElement('p');
    detached.textContent = 'elsewhere';
    const stale = document.createRange();
    stale.selectNodeContents(detached);

    insertLinkAtSelection(editor, '/events', stale);

    // The only usable fallback is the end of this editor, never the stale node.
    expect(editor.innerHTML).toBe('Read <a href="/events">/events</a>');
  });

  it('unwraps a link without losing the words around it', () => {
    editor.innerHTML = '<strong>Before</strong> <a href="/events">Events</a> after';
    const text = textNode('Events');

    expect(unlinkSelection(editor, rangeIn(text, 0, text.length))).toBe(true);
    expect(editor.innerHTML).toBe('<strong>Before</strong> Events after');
    expect(editor.querySelector('a')).toBeNull();
  });

  it('unwraps every link the selection touches', () => {
    editor.innerHTML = '<a href="/a">One</a> and <a href="/b">Two</a>';
    const start = textNode('One');
    const end = textNode('Two');
    const range = document.createRange();
    range.setStart(start, 0);
    range.setEnd(end, end.length);

    expect(unlinkSelection(editor, range)).toBe(true);
    expect(editor.innerHTML).toBe('One and Two');
  });

  it('reports no removal when the selection is not in a link', () => {
    editor.innerHTML = 'Plain text';
    const text = textNode('Plain');

    expect(unlinkSelection(editor, rangeIn(text, 0, 5))).toBe(false);
    expect(editor.innerHTML).toBe('Plain text');
  });

  it('remembers a selection after focus leaves, and refuses one from another editor', () => {
    editor.innerHTML = 'Remember me';
    const range = rangeIn(textNode('Remember'), 0, 8);
    rememberSelection(editor, range);
    window.getSelection()?.removeAllRanges();
    expect(selectionRangeInEditor(editor)?.toString()).toBe('Remember');

    const other = document.createElement('div');
    document.body.appendChild(other);
    other.textContent = 'Other';
    const foreign = document.createRange();
    foreign.selectNodeContents(other);
    rememberSelection(editor, foreign);

    // A foreign range must not overwrite what this editor already remembered.
    expect(selectionRangeInEditor(editor)?.toString()).toBe('Remember');
    other.remove();
  });

  it('forgets nothing when there is no selection to remember', () => {
    editor.innerHTML = 'Remember me';
    rememberSelection(editor, rangeIn(textNode('Remember'), 0, 8));
    window.getSelection()?.removeAllRanges();
    rememberSelection(editor, null);
    expect(selectionRangeInEditor(editor)?.toString()).toBe('Remember');
  });

  it('places the caret at the end of the editor', () => {
    editor.innerHTML = 'The end';
    placeCaretAtEnd(editor);

    const range = selectionRangeInEditor(editor);
    expect(range?.collapsed).toBe(true);
    expect(range?.startContainer).toBe(editor);
    expect(range?.startOffset).toBe(editor.childNodes.length);
  });

  it('rejects a stale range and one whose link is outside this editor', () => {
    editor.innerHTML = 'Text';
    const stale = document.createRange();
    stale.selectNodeContents(document.createElement('p'));
    expect(anchorAtRange(editor, stale)).toBeNull();

    // A contenteditable can sit inside a link (a card, a button). That outer
    // anchor is not the editor's link and must not be updated or unwrapped.
    const outer = document.createElement('a');
    outer.setAttribute('href', '/outer');
    const inner = document.createElement('div');
    inner.setAttribute('contenteditable', 'true');
    inner.textContent = 'Linked';
    outer.appendChild(inner);
    document.body.appendChild(outer);
    const range = document.createRange();
    range.selectNodeContents(inner);
    expect(anchorAtRange(inner, range)).toBeNull();
    outer.remove();
  });

  it('returns no href when there is neither a range nor a selection', () => {
    editor.innerHTML = '<a href="/events">events</a>';
    expect(currentLinkHref(editor, null)).toBe('');
  });

  it('falls back to the live selection when the captured range is stale', () => {
    editor.innerHTML = 'Read <a href="/events">events</a> now';
    select(rangeIn(textNode('events'), 1));
    const stale = document.createRange();
    stale.selectNodeContents(document.createElement('p'));
    expect(currentLinkHref(editor, stale)).toBe('/events');
  });

  it('uses the live selection when no captured range is passed', () => {
    editor.innerHTML = 'Join us';
    select(rangeIn(textNode('Join us'), 5, 7));
    insertLinkAtSelection(editor, '/events', null);
    expect(editor.innerHTML).toBe('Join <a href="/events">us</a>');
  });

  it('does nothing for a collapsed caret outside a link', () => {
    editor.innerHTML = 'Plain text';
    expect(unlinkSelection(editor, rangeIn(textNode('Plain'), 2))).toBe(false);
  });

  it('removes the link in the live selection when no range is captured', () => {
    editor.innerHTML = '<a href="/events">events</a>';
    select(rangeIn(textNode('events'), 0, 6));
    expect(unlinkSelection(editor)).toBe(true);
    expect(editor.querySelector('a')).toBeNull();
  });

  it('unwraps an element only when it has a parent and children', () => {
    const detachedAnchor = document.createElement('a');
    detachedAnchor.textContent = 'gone';
    expect(unwrapElement(detachedAnchor)).toBeNull();

    editor.innerHTML = '<a href="/empty"></a>';
    const empty = editor.querySelector('a') as HTMLAnchorElement;
    expect(unwrapElement(empty)).toBeNull();
    expect(editor.querySelector('a')).toBeNull();
  });

  it('does nothing when there is no selection to remember', () => {
    const blank = document.createElement('div');
    document.body.appendChild(blank);
    window.getSelection()?.removeAllRanges();
    rememberSelection(blank);
    expect(selectionRangeInEditor(blank)).toBeNull();
    blank.remove();
  });

  it('refuses a live selection that belongs to another editor', () => {
    editor.innerHTML = 'Mine';
    const other = document.createElement('div');
    other.setAttribute('contenteditable', 'true');
    other.textContent = 'Theirs';
    document.body.appendChild(other);
    select(rangeIn(other.firstChild as Text, 0, 6));
    expect(selectionRangeInEditor(editor)).toBeNull();
    other.remove();
  });

  it('does nothing when the environment has no selection object', () => {
    editor.innerHTML = 'Text';
    const spy = vi.spyOn(window, 'getSelection').mockReturnValue(null);
    expect(() => placeCaretAtEnd(editor)).not.toThrow();
    spy.mockRestore();
  });
});
