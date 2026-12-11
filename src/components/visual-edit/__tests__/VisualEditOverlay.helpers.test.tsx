// @vitest-environment jsdom-same-realm
import { describe, expect, it } from 'vitest';
import {
  closeInlineEditElement,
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
