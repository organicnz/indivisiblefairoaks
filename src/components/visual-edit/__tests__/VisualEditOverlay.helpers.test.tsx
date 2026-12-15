// @vitest-environment jsdom-same-realm
import { describe, expect, it } from 'vitest';
import {
  closeInlineEditElement,
  readLiveInlineBlock,
  resolveBlockContentRoot,
  resolveInlineAnchor,
} from '../visual-edit-overlay-helpers';

describe('resolveInlineAnchor', () => {
  it('selects the anchor under the caret when a paragraph has several links', () => {
    const paragraph = document.createElement('p');
    paragraph.innerHTML = '<a href="/one">one</a> and <a href="/two">two</a>';
    document.body.append(paragraph);
    const second = paragraph.querySelectorAll('a')[1];
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(second);
    selection?.removeAllRanges();
    selection?.addRange(range);

    expect(resolveInlineAnchor(paragraph)).toBe(second);
  });

  it('refuses to guess between several anchors with no caret inside one', () => {
    const paragraph = document.createElement('p');
    paragraph.innerHTML = '<a href="/one">one</a> and <a href="/two">two</a>';
    document.body.append(paragraph);
    window.getSelection()?.removeAllRanges();

    expect(resolveInlineAnchor(paragraph)).toBeNull();
  });

  it('falls back to the only anchor in the element', () => {
    const paragraph = document.createElement('p');
    paragraph.innerHTML = 'Read the <a href="/one">guide</a>';
    document.body.append(paragraph);
    window.getSelection()?.removeAllRanges();

    expect(resolveInlineAnchor(paragraph)).toBe(paragraph.querySelector('a'));
  });
});

describe('closeInlineEditElement', () => {
  it('removes editor state rather than persisting it as content', () => {
    const link = document.createElement('a');
    link.className = 'visual-inline-active';
    link.setAttribute('contenteditable', 'true');

    closeInlineEditElement(link);

    expect(link.hasAttribute('contenteditable')).toBe(false);
    expect(link.hasAttribute('class')).toBe(false);
  });
});

describe('readLiveInlineBlock', () => {
  it('reads clean textual HTML without editor state', () => {
    const paragraph = document.createElement('p');
    paragraph.innerHTML =
      'Hello <mark>key</mark> <em contenteditable="true" class="visual-inline-active">world</em>';
    const block = { id: 'p1', type: 'paragraph', html: 'Old' } as const;

    expect(readLiveInlineBlock(block, paragraph, paragraph)).toEqual({
      id: 'p1',
      type: 'paragraph',
      html: 'Hello <mark>key</mark> <em>world</em>',
    });
  });

  it('unwraps a lone quote/callout paragraph instead of nesting it', () => {
    const quote = document.createElement('blockquote');
    quote.innerHTML = '<p>Keep <mark>this</mark></p>';
    const block = { id: 'q1', type: 'quote', html: 'Old' } as const;

    expect(readLiveInlineBlock(block, quote, quote)).toEqual({
      id: 'q1',
      type: 'quote',
      html: 'Keep <mark>this</mark>',
    });
  });

  it('reads every list item from the owning list', () => {
    const list = document.createElement('ul');
    list.innerHTML = '<li>One</li><li contenteditable="true">Two</li>';
    const second = list.children[1] as HTMLElement;
    const block = { id: 'l1', type: 'bulletList' as const, items: ['One', 'Two'] };

    expect(readLiveInlineBlock(block, second, list)).toEqual({
      id: 'l1',
      type: 'bulletList',
      items: ['One', 'Two'],
    });
  });

  it('reads code text and button label with its live destination', () => {
    const pre = document.createElement('pre');
    pre.innerHTML = '<code>const x = 2;</code>';
    expect(readLiveInlineBlock({ id: 'c1', type: 'code', text: 'const x = 1;' }, pre, pre)).toEqual(
      { id: 'c1', type: 'code', text: 'const x = 2;' }
    );

    const wrapper = document.createElement('div');
    wrapper.className = 'cw cw-action';
    wrapper.innerHTML = '<a href="/take-action" class="cw-button">Take Action</a>';
    const anchor = wrapper.querySelector('a') as HTMLAnchorElement;
    expect(
      readLiveInlineBlock({ id: 'b1', type: 'button', label: 'Old', href: '/old' }, anchor, wrapper)
    ).toEqual({ id: 'b1', type: 'button', label: 'Take Action', href: '/take-action' });
  });

  it('refuses layout wrappers and blocks with no inline representation', () => {
    const section = document.createElement('section');
    const paragraph = document.createElement('p');
    paragraph.textContent = 'Inside';
    section.append(paragraph);

    expect(
      readLiveInlineBlock({ id: 'p1', type: 'paragraph', html: 'Old' }, section, section)
    ).toBeNull();
    expect(
      readLiveInlineBlock(
        { id: 'u1', type: 'unsupported', html: '<div>legacy</div>' },
        paragraph,
        paragraph
      )
    ).toBeNull();
  });
});

describe('resolveBlockContentRoot', () => {
  const section = document.createElement('section');
  const paragraph = document.createElement('p');
  const link = document.createElement('a');
  paragraph.append('Read the ', link);
  section.append(paragraph);

  it('climbs from an inline element to the paragraph inside the section', () => {
    expect(resolveBlockContentRoot(link, section)).toBe(paragraph);
  });

  it('refuses the layout wrapper as a block content root', () => {
    // The <section> is a block's DOM address, not its content: reading it
    // would capture every sibling block too.
    expect(resolveBlockContentRoot(section, section)).toBeNull();
  });

  it('accepts a textual block root', () => {
    expect(resolveBlockContentRoot(paragraph, paragraph)).toBe(paragraph);
  });

  it('accepts the cw- div roots the serializer writes for callouts and buttons', () => {
    const callout = document.createElement('div');
    callout.className = 'cw cw-callout cw-callout--info';
    const inner = document.createElement('p');
    callout.append(inner);
    expect(resolveBlockContentRoot(inner, callout)).toBe(inner);
    expect(resolveBlockContentRoot(callout, callout)).toBe(callout);
  });
});
