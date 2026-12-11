// @vitest-environment jsdom-same-realm
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  anchorAtRange,
  currentLinkHref,
  inlinePasteHtml,
  insertLinkAtSelection,
  linkInsertionRefusal,
  pasteInlineAtSelection,
  placeCaretAtEnd,
  rememberSelection,
  selectionRangeInEditor,
  unlinkSelection,
  unwrapElement,
} from '@/lib/rich-text-dom';
import { sanitizeWPContent } from '@/lib/sanitize';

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

  it('normalizes a wider selection through an existing link into one anchor', () => {
    editor.innerHTML = 'Click <a href="/a">here</a> now';
    const range = document.createRange();
    range.setStart(textNode('Click '), 0);
    range.setEnd(textNode('here'), 4);

    insertLinkAtSelection(editor, '/b', range);

    // Wrapping the extracted fragment unchanged would nest `<a href="/b">`
    // around `<a href="/a">`; the sanitizer then splits them into two
    // destinations the author never chose.
    expect(editor.querySelectorAll('a')).toHaveLength(1);
    expect(editor.querySelector('a')?.getAttribute('href')).toBe('/b');
    expect(editor.querySelector('a')?.textContent).toBe('Click here');
    expect(editor.innerHTML).toBe('<a href="/b">Click here</a> now');
  });

  it('treats a selection that starts in a link and runs past it as a wrap', () => {
    editor.innerHTML = 'Read <a href="/a">events</a> now';
    const range = document.createRange();
    range.setStart(textNode('events'), 0);
    range.setEnd(textNode(' now'), 4);

    insertLinkAtSelection(editor, '/b', range);

    expect(editor.querySelectorAll('a')).toHaveLength(1);
    expect(editor.querySelector('a')?.textContent).toBe('events now');
    expect(editor.innerHTML).toBe('Read <a href="/b">events now</a>');
  });

  it('prefills a non-collapsed selection wholly inside one link', () => {
    editor.innerHTML = 'Read <a href="/events">events</a> now';
    expect(currentLinkHref(editor, rangeIn(textNode('events'), 1, 5))).toBe('/events');
  });

  it('keeps an image-only link when cleaning up empty anchors', () => {
    editor.innerHTML = 'Before <a href="/old"><img src="/x.png" alt=""></a> after';
    const before = textNode('Before ');

    insertLinkAtSelection(editor, '/new', rangeIn(before, 0, before.length));

    expect(editor.querySelector('a[href="/new"]')?.textContent).toBe('Before ');
    expect(editor.querySelector('a[href="/old"] img')).not.toBeNull();
  });

  it('keeps pre-existing target and empty anchors elsewhere in the block', () => {
    editor.innerHTML = 'Before <a name="agenda"></a> and <a href="/empty"></a> after';
    const before = textNode('Before ');

    insertLinkAtSelection(editor, '/new', rangeIn(before, 0, before.length));

    // Only anchors this insertion emptied may be removed; these two were
    // already there and are not the operation's to delete.
    expect(editor.querySelector('a[name="agenda"]')).not.toBeNull();
    expect(editor.querySelector('a[href="/empty"]')).not.toBeNull();
  });

  it('normalizes a selection spanning two links into one anchor', () => {
    editor.innerHTML = '<a href="/a">One</a> and <a href="/b">Two</a>';
    const range = document.createRange();
    range.setStart(textNode('One'), 0);
    range.setEnd(textNode('Two'), 3);

    insertLinkAtSelection(editor, '/new', range);

    expect(editor.querySelectorAll('a')).toHaveLength(1);
    expect(editor.querySelector('a')?.getAttribute('href')).toBe('/new');
    expect(editor.querySelector('a')?.textContent).toBe('One and Two');
  });

  it('keeps a pre-existing empty anchor that the selection covers', () => {
    editor.innerHTML = 'Click <a href="/empty"></a>here now';
    const range = document.createRange();
    range.setStart(textNode('Click '), 0);
    range.setEnd(textNode('here'), 4);

    expect(insertLinkAtSelection(editor, '/new', range)).toBe(true);

    expect(editor.querySelector('a[href="/empty"]')).not.toBeNull();
    expect(editor.querySelector('a[href="/new"]')?.textContent).toBe('Click here');
  });

  it('keeps selected icon-only anchors with no text, media or accessible name', () => {
    editor.innerHTML = 'Click <a class="icon-social"></a>and <a aria-label="Social"></a>here';
    const range = document.createRange();
    range.setStart(textNode('Click '), 0);
    range.setEnd(textNode('here'), 4);

    insertLinkAtSelection(editor, '/new', range);

    expect(editor.querySelector('a.icon-social')).not.toBeNull();
    expect(editor.querySelector('a[aria-label="Social"]')).not.toBeNull();
    expect(editor.querySelector('a[href="/new"]')?.textContent).toBe('Click and here');
  });

  it('refuses to reorder a named anchor that has its own text', () => {
    editor.innerHTML = 'Read <a href="/a" id="section">events</a> now';
    const range = document.createRange();
    range.setStart(textNode('Read '), 0);
    range.setEnd(textNode('events'), 4);

    expect(linkInsertionRefusal(editor, range)).toMatch(/in-page anchor/i);
    expect(insertLinkAtSelection(editor, '/new', range)).toBe(false);
    expect(editor.innerHTML).toBe('Read <a href="/a" id="section">events</a> now');
  });

  it('still edits a named anchor when the selection is wholly inside it', () => {
    editor.innerHTML = 'Read <a href="/a" id="section">events</a> now';
    const anchor = editor.querySelector('a') as HTMLAnchorElement;
    const range = rangeIn(textNode('events'), 1, 5);

    expect(linkInsertionRefusal(editor, range)).toBeNull();
    expect(insertLinkAtSelection(editor, '/new', range)).toBe(true);
    expect(anchor.getAttribute('href')).toBe('/new');
    expect(anchor.getAttribute('id')).toBe('section');
  });

  it('lifts a selected in-page target out instead of deleting it', () => {
    editor.innerHTML = 'Click <a name="agenda"></a>here now';
    const range = document.createRange();
    range.setStart(textNode('Click '), 0);
    range.setEnd(textNode('here'), 4);

    insertLinkAtSelection(editor, '/new', range);

    // The target must survive and must not sit inside the new anchor.
    const target = editor.querySelector('a[name="agenda"]');
    expect(target).not.toBeNull();
    expect(target?.closest('a')).toBe(target);
    expect(editor.querySelector('a[href="/new"]')?.textContent).toBe('Click here');
  });

  it('does not prefill a link when the selection runs outside it', () => {
    editor.innerHTML = 'Read <a href="/a">events</a> now';
    const range = document.createRange();
    range.setStart(textNode('events'), 0);
    range.setEnd(textNode(' now'), 4);

    expect(currentLinkHref(editor, range)).toBe('');
  });

  it('publishes one destination after a mixed selection', () => {
    editor.innerHTML = 'Click <a href="/a">here</a> now';
    const range = document.createRange();
    range.setStart(textNode('Click '), 0);
    range.setEnd(textNode('here'), 4);
    insertLinkAtSelection(editor, '/b', range);

    const published = sanitizeWPContent(editor.innerHTML);
    expect(published.match(/<a /g)).toHaveLength(1);
    expect(published).toContain('href="/b"');
    expect(published).not.toContain('href="/a"');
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

  it('refuses a cross-block range even after this editor remembered its caret', () => {
    editor.innerHTML = 'Mine';
    // Creating or focusing a block stores its caret. That must not turn a
    // later cross-block selection into a collapsed range at the end of it.
    placeCaretAtEnd(editor);
    const other = document.createElement('div');
    other.setAttribute('contenteditable', 'true');
    other.textContent = 'Theirs';
    document.body.appendChild(other);

    const across = document.createRange();
    across.setStart(editor.firstChild as Text, 0);
    across.setEnd(other.firstChild as Text, 6);
    select(across);
    expect(selectionRangeInEditor(editor)).toBeNull();
    expect(selectionRangeInEditor(other)).toBeNull();

    // A live selection wholly in the other editor is refused as well, even
    // though this editor still remembers where its own caret was.
    select(rangeIn(other.firstChild as Text, 0, 6));
    expect(selectionRangeInEditor(editor)).toBeNull();
    other.remove();
  });

  it('drops a pasted link when the caret is inside an existing one', () => {
    editor.innerHTML = 'Read <a href="/guide">the guide</a> now';
    select(rangeIn(textNode('the guide'), 3));
    const content = {
      html: '<p>Visit <a href="https://indivisible.org/events">events</a> today</p>',
      text: 'Visit events today',
    };

    expect(inlinePasteHtml(editor, content)).toBe('Visit events today');
    expect(pasteInlineAtSelection(editor, content)).toBe(true);

    // The caret was in the paragraph's link, not in the session root. A link
    // inserted there would be an <a> inside an <a>.
    expect(editor.querySelectorAll('a')).toHaveLength(1);
    expect(editor.querySelector('a a')).toBeNull();
    expect(editor.querySelector('a')?.getAttribute('href')).toBe('/guide');
    expect(editor.querySelector('a')?.textContent).toContain('Visit events today');
  });

  it('keeps a one-line surface on one line', () => {
    editor.innerHTML = 'Start';
    placeCaretAtEnd(editor);

    expect(
      inlinePasteHtml(
        editor,
        { html: '<p>One</p><p>Two</p>', text: 'One\n\nTwo' },
        { oneLine: true }
      )
    ).toBe('One Two');
  });

  it('inserts literal text for a surface whose model is text', () => {
    editor.innerHTML = 'Code';
    placeCaretAtEnd(editor);

    expect(
      pasteInlineAtSelection(
        editor,
        { html: '<p><b>bold</b></p>', text: 'a\nb' },
        { plainText: true }
      )
    ).toBe(true);

    expect(editor.querySelector('b, strong')).toBeNull();
    expect(editor.textContent).toBe('Codea\nb');
  });

  it('does nothing when the environment has no selection object', () => {
    editor.innerHTML = 'Text';
    const spy = vi.spyOn(window, 'getSelection').mockReturnValue(null);
    expect(() => placeCaretAtEnd(editor)).not.toThrow();
    spy.mockRestore();
  });
});
