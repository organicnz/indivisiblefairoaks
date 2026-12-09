// @vitest-environment jsdom-same-realm
import { describe, expect, it, vi } from 'vitest';
import {
  cancelVisualEditLink,
  confirmVisualEditLink,
} from '@/components/visual-edit/visual-edit-link-actions';

function makeEditor() {
  const editor = document.createElement('div');
  editor.contentEditable = 'true';
  editor.textContent = 'Read the update';
  document.body.append(editor);
  return editor;
}

function rangeFor(editor: HTMLElement, start: number, end: number) {
  const range = document.createRange();
  const node = editor.firstChild!;
  range.setStart(node, start);
  range.setEnd(node, end);
  return range;
}

describe('visual edit link actions', () => {
  it('updates an edited anchor in place and commits the inline edit', () => {
    const editor = makeEditor();
    const anchor = document.createElement('a');
    anchor.href = '/old';
    const text = document.createTextNode('link');
    anchor.append(text);
    editor.replaceChildren(anchor);

    const commitInlineEdit = vi.fn();
    const context = {
      linkRangeRef: { current: null },
      linkAnchorElementRef: { current: editor },
      inlineSessionRef: { current: { element: editor } as never },
      restoreCapturedLinkRange: () => false,
      focusInlineEditorOrFallback: vi.fn(),
      clearLinkCapture: vi.fn(),
      commitInlineEdit,
    };

    const result = confirmVisualEditLink(
      { href: '/new' } as never,
      { url: '/old', editAnchor: anchor } as never,
      context
    );

    expect(result).toEqual({ ok: true });
    expect(anchor.getAttribute('href')).toBe('/new');
    expect(commitInlineEdit).toHaveBeenCalledWith(context.inlineSessionRef.current);
    expect(context.clearLinkCapture).toHaveBeenCalled();
  });

  it('wraps the captured selection in one anchor', () => {
    const editor = makeEditor();
    const range = rangeFor(editor, 0, 4);
    const commitInlineEdit = vi.fn();
    const context = {
      linkRangeRef: { current: range },
      linkAnchorElementRef: { current: null },
      inlineSessionRef: { current: { element: editor } as never },
      restoreCapturedLinkRange: () => true,
      focusInlineEditorOrFallback: vi.fn(),
      clearLinkCapture: vi.fn(),
      commitInlineEdit,
    };

    const result = confirmVisualEditLink(
      { href: '/donate' } as never,
      { url: '' } as never,
      context
    );

    expect(result).toEqual({ ok: true });
    expect(editor.querySelector('a')?.getAttribute('href')).toBe('/donate');
    expect(commitInlineEdit).toHaveBeenCalled();
  });

  it('focuses the editor when a cancelled capture can no longer be restored', () => {
    const editor = makeEditor();
    const focus = vi.fn();
    const clear = vi.fn();
    const context = {
      linkRangeRef: { current: rangeFor(editor, 0, 2) },
      linkAnchorElementRef: { current: null },
      inlineSessionRef: { current: null },
      restoreCapturedLinkRange: () => false,
      focusInlineEditorOrFallback: focus,
      clearLinkCapture: clear,
      commitInlineEdit: vi.fn(),
    };

    cancelVisualEditLink({ url: '' } as never, context);

    expect(focus).toHaveBeenCalled();
    expect(clear).toHaveBeenCalled();
  });
});
