// @vitest-environment jsdom-same-realm
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyInlineFormatCommand } from '@/components/editor/inline-command-apply';

function selectContents(node: Node): void {
  const range = document.createRange();
  range.selectNodeContents(node);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

describe('inline command DOM apply', () => {
  let editor: HTMLDivElement;

  beforeEach(() => {
    editor = document.createElement('div');
    editor.setAttribute('contenteditable', 'true');
    editor.textContent = 'Alpha beta';
    document.body.appendChild(editor);
    selectContents(editor);
  });

  afterEach(() => {
    window.getSelection()?.removeAllRanges();
    editor.remove();
  });

  it('applies tag marks, highlight and clear to an explicit editable', () => {
    expect(applyInlineFormatCommand('bold', editor)).toBe(true);
    expect(editor.innerHTML).toBe('<strong>Alpha beta</strong>');

    selectContents(editor.querySelector('strong') ?? editor);
    expect(applyInlineFormatCommand('highlight', editor)).toBe(true);
    expect(editor.querySelector('mark')).not.toBeNull();

    selectContents(editor.querySelector('mark') ?? editor);
    expect(applyInlineFormatCommand('clear', editor)).toBe(true);
    expect(editor.innerHTML).toBe('Alpha beta');
  });

  it('falls back to the editable that owns the current selection', () => {
    expect(applyInlineFormatCommand('italic')).toBe(true);
    expect(editor.innerHTML).toBe('<em>Alpha beta</em>');
  });

  it('refuses link and block commands because their owners decide the DOM', () => {
    expect(applyInlineFormatCommand('link', editor)).toBe(false);
    expect(applyInlineFormatCommand('editLink', editor)).toBe(false);
    expect(applyInlineFormatCommand('h2', editor)).toBe(false);
    expect(editor.innerHTML).toBe('Alpha beta');
  });

  it('returns false when no editable owns the selection', () => {
    window.getSelection()?.removeAllRanges();
    expect(applyInlineFormatCommand('bold', null)).toBe(false);
  });
});
