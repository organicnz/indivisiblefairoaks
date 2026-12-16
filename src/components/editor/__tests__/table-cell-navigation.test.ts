// @vitest-environment jsdom-same-realm
import { afterEach, describe, expect, it } from 'vitest';
import { moveTableCellFocus } from '../blocks/table/table-cell-navigation';

describe('moveTableCellFocus', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  function makeScope({ interleaved = false }: { interleaved?: boolean } = {}) {
    const scope = document.createElement('div');
    scope.setAttribute('data-table-editor-scope', '');
    scope.innerHTML = interleaved
      ? `
        <div data-editor-table-cell-wrapper="">
          <div data-editor-table-cell="" contenteditable="true" tabindex="0">Head A</div>
        </div>
        <button type="button">Reorder column</button>
        <div data-editor-table-cell="" contenteditable="true" tabindex="0">Head B</div>
      `
      : `
        <div data-editor-table-cell-wrapper="">
          <div data-editor-table-cell="" contenteditable="true" tabindex="0">Head A</div>
          <button type="button">Bold</button>
        </div>
        <div data-editor-table-cell-wrapper="">
          <div data-editor-table-cell="" contenteditable="true" tabindex="0">Head B</div>
        </div>
        <div data-editor-table-cell="" contenteditable="true" tabindex="0">Row 1 A</div>
        <div data-editor-table-cell="" contenteditable="true" tabindex="0">Row 1 B</div>
      `;
    document.body.appendChild(scope);
    return [...scope.querySelectorAll<HTMLElement>('[data-editor-table-cell]')];
  }

  it('walks forward and backward between adjacent cells and ignores the current cell toolbar', () => {
    const [first, second, third, fourth] = makeScope();
    expect(moveTableCellFocus(first, 'forward')).toBe(true);
    expect(document.activeElement).toBe(second);

    expect(moveTableCellFocus(second, 'forward')).toBe(true);
    expect(document.activeElement).toBe(third);

    expect(moveTableCellFocus(third, 'backward')).toBe(true);
    expect(document.activeElement).toBe(second);

    expect(moveTableCellFocus(fourth, 'backward')).toBe(true);
    expect(document.activeElement).toBe(third);
  });

  it('does not skip another keyboard control between two cells', () => {
    const [first, second] = makeScope({ interleaved: true });
    expect(moveTableCellFocus(first, 'forward')).toBe(false);
    expect(document.activeElement).not.toBe(second);
  });

  it('places the caret at the end of the destination cell and remembers it', () => {
    const [first, second] = makeScope();
    second.innerHTML = '<strong>Next cell</strong>';
    first.focus();

    expect(moveTableCellFocus(first, 'forward')).toBe(true);
    expect(document.activeElement).toBe(second);
    const selection = window.getSelection();
    expect(selection?.rangeCount).toBe(1);
    expect(selection?.getRangeAt(0).collapsed).toBe(true);
    expect(selection?.anchorNode).toBe(second);
    expect(selection?.anchorOffset).toBe(second.childNodes.length);
  });

  it('returns false at either edge and without a table scope', () => {
    const [first, , , fourth] = makeScope();
    expect(moveTableCellFocus(first, 'backward')).toBe(false);
    expect(moveTableCellFocus(fourth, 'forward')).toBe(false);

    const loose = document.createElement('div');
    loose.setAttribute('data-editor-table-cell', '');
    document.body.appendChild(loose);
    expect(moveTableCellFocus(loose, 'forward')).toBe(false);
    expect(moveTableCellFocus(null, 'forward')).toBe(false);
  });
});
