// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TableBlockEditor } from '@/components/admin/content/blocks/TableBlockEditor';
import { type Block, serializeBlocks } from '@/lib/blocks';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const TABLE: Block = {
  id: 'table-1',
  type: 'table',
  head: ['Name', 'Role', 'Notes'],
  rows: [
    ['Erin', 'Lead', 'first'],
    ['Ada', 'Organizer', 'second'],
    ['Sam', 'Volunteer', 'third'],
  ],
};

describe('inline table editor actions', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  const render = (block: Block, onUpdate = vi.fn()) => {
    act(() => {
      root.render(
        <TableBlockEditor
          block={block}
          index={0}
          registerRef={() => () => undefined}
          onInput={vi.fn()}
          onKeyDown={vi.fn()}
          onPaste={vi.fn()}
          onUpdate={onUpdate}
          registerRegion={vi.fn()}
          onOpenLinkEditor={vi.fn()}
          onCloseLinkEditor={vi.fn()}
          onApplyLink={() => null}
          onRemoveLink={vi.fn()}
          linkEditorOpen={false}
          linkEditorHref=""
          onPickBlock={vi.fn()}
        />
      );
    });
    return onUpdate;
  };

  const button = (label: string) => {
    const found = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    if (!found) throw new Error(`No button labelled ${label}`);
    return found;
  };

  const select = (label: string, value: number) => {
    const found = container.querySelector<HTMLSelectElement>(`select[aria-label="${label}"]`);
    if (!found) throw new Error(`No select labelled ${label}`);
    act(() => {
      found.value = String(value);
      found.dispatchEvent(new Event('change', { bubbles: true }));
    });
  };

  /** Press the two-step control's idle button, then its confirm button. */
  const confirm = (label: string, confirmLabel = 'Delete') => {
    act(() => button(label).click());
    const confirmButton = [...container.querySelectorAll('fieldset button')].find(
      (candidate) => candidate.textContent === confirmLabel
    );
    if (!confirmButton) throw new Error(`No confirm button for ${label}`);
    act(() => (confirmButton as HTMLButtonElement).click());
  };

  const clickText = (text: string) => {
    const found = [...container.querySelectorAll('button')].find((candidate) =>
      candidate.textContent?.includes(text)
    );
    if (!found) throw new Error(`No button containing ${text}`);
    act(() => found.click());
  };

  const richCell = (label: string) => {
    const found = container.querySelector<HTMLElement>(
      `[contenteditable="true"][aria-label="${label}"]`
    );
    if (!found) throw new Error(`No rich-text cell labelled ${label}`);
    return found;
  };

  const selectCellContents = (cell: HTMLElement) => {
    act(() => cell.focus());
    const range = document.createRange();
    range.selectNodeContents(cell);
    const selection = window.getSelection();
    if (!selection) throw new Error('No selection');
    selection.removeAllRanges();
    selection.addRange(range);
    act(() => cell.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
  };

  const pressShortcut = (cell: HTMLElement, key: string, init: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    });
    act(() => cell.dispatchEvent(event));
    return event;
  };

  const lastPatch = (onUpdate: ReturnType<typeof vi.fn>) => {
    const call = onUpdate.mock.calls.at(-1) as [string, { rows: string[][] }, string | null];
    return call[1];
  };

  it('deletes the named column from the header and every row', () => {
    const onUpdate = render(TABLE);

    select('Column to delete', 1);
    confirm('Delete column 2');

    expect(onUpdate).toHaveBeenCalledWith(
      'table-1',
      {
        head: ['Name', 'Notes'],
        rows: [
          ['Erin', 'first'],
          ['Ada', 'second'],
          ['Sam', 'third'],
        ],
      },
      null
    );
  });

  it('offers deletes only while the table has a column or row left to remove', () => {
    render(TABLE);
    // 24px minimum target (WCAG 2.2 AA 2.5.8); jsdom cannot measure layout.
    expect(button('Delete column 1').className).toContain('h-6');
    expect(container.querySelector('select[aria-label="Column to delete"]')?.className).toContain(
      'h-6'
    );
    expect(button('Delete row 1').className).toContain('h-6');
    expect(container.querySelector('select[aria-label="Row to delete"]')?.className).toContain(
      'h-6'
    );

    const oneColumn = { ...TABLE, head: ['Name'], rows: [['Erin']] };
    act(() => root.unmount());
    root = createRoot(container);
    render(oneColumn);

    expect(container.querySelector('select[aria-label="Column to delete"]')).toBeNull();
    expect(container.querySelector('button[aria-label="Delete column 1"]')).toBeNull();
  });

  it('deletes the row a writer names, not only the last row', () => {
    const onUpdate = render(TABLE);

    select('Row to delete', 1);
    confirm('Delete row 2');

    expect(onUpdate).toHaveBeenCalledWith(
      'table-1',
      {
        head: ['Name', 'Role', 'Notes'],
        rows: [
          ['Erin', 'Lead', 'first'],
          ['Sam', 'Volunteer', 'third'],
        ],
      },
      null
    );
  });

  it('adds a column to the header and every row', () => {
    const onUpdate = render(TABLE);

    clickText('Add column');

    expect(onUpdate).toHaveBeenCalledWith(
      'table-1',
      {
        head: ['Name', 'Role', 'Notes', 'Column 4'],
        rows: [
          ['Erin', 'Lead', 'first', ''],
          ['Ada', 'Organizer', 'second', ''],
          ['Sam', 'Volunteer', 'third', ''],
        ],
      },
      null
    );
  });

  it('keeps bold, italic and a link in a cell through render, edit and save', () => {
    const onUpdate = render({
      id: 'formatted',
      type: 'table',
      head: ['<strong>Name</strong>', 'Notes'],
      rows: [
        ['<strong>Erin</strong> and <em>ready</em>', '<em>first</em>'],
        ['Ada', '<a href="/news">second</a>'],
      ],
    });

    expect(richCell('Column 1 heading').innerHTML).toBe('<strong>Name</strong>');
    const cell = richCell('Row 1 column 1');
    expect(cell.innerHTML).toBe('<strong>Erin</strong> and <em>ready</em>');

    act(() => {
      cell.innerHTML = '<strong>Erin B.</strong> and <em>ready</em> with <a href="/news">news</a>';
      cell.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const patch = lastPatch(onUpdate);
    expect(patch.rows[0][0]).toBe(
      '<strong>Erin B.</strong> and <em>ready</em> with <a href="/news">news</a>'
    );
    expect(patch.rows[0][1]).toBe('<em>first</em>');
    expect(patch.rows[1][1]).toBe('<a href="/news">second</a>');

    // The save is the promise: the edited marks must be in the serialized HTML.
    const saved = serializeBlocks([
      { id: 'formatted', type: 'table', head: ['<strong>Name</strong>', 'Notes'], ...patch },
    ]);
    expect(saved).toContain('<th><strong>Name</strong></th>');
    expect(saved).toContain(
      '<td><strong>Erin B.</strong> and <em>ready</em> with <a href="/news">news</a></td>'
    );
  });

  it('derives pressed state and link availability from the shared selection format', () => {
    render({
      id: 'active-cell',
      type: 'table',
      head: ['Name'],
      rows: [['<strong>Erin</strong> <mark>ready</mark> <a href="/events">events</a>']],
    });
    const cell = richCell('Row 1 column 1');
    const placeCaret = (needle: string, offset: number) => {
      act(() => cell.focus());
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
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
          act(() => cell.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })));
          return;
        }
        node = walker.nextNode();
      }
      throw new Error(`No text ${needle}`);
    };

    placeCaret('Erin', 2);
    expect(button('Bold').getAttribute('aria-pressed')).toBe('true');
    expect(button('Highlight').getAttribute('aria-pressed')).toBe('false');

    placeCaret('ready', 2);
    expect(button('Highlight').getAttribute('aria-pressed')).toBe('false');
    expect(button('Bold').getAttribute('aria-pressed')).toBe('false');

    act(() => {
      const range = document.createRange();
      const text = cell.querySelector('a')?.firstChild;
      if (!text) throw new Error('expected the cell link text');
      range.selectNodeContents(text);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      cell.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    expect(button('Edit link').getAttribute('aria-pressed')).toBe('true');
    expect(button('Remove link')).toBeDefined();
    expect(container.querySelector('button[aria-label="Insert link"]')).toBeNull();
  });

  it('supports the shared bold, italic and link shortcuts in a cell', () => {
    const onUpdate = render({ id: 'shortcuts', type: 'table', head: ['Name'], rows: [['Erin']] });
    const cell = richCell('Row 1 column 1');
    selectCellContents(cell);

    const bold = pressShortcut(cell, 'b', { ctrlKey: true });
    expect(bold.defaultPrevented).toBe(true);
    expect(lastPatch(onUpdate).rows[0][0]).toBe('<strong>Erin</strong>');

    const italic = pressShortcut(cell, 'i', { metaKey: true });
    expect(italic.defaultPrevented).toBe(true);
    expect(lastPatch(onUpdate).rows[0][0]).toBe('<strong><em>Erin</em></strong>');

    const shifted = pressShortcut(cell, 'b', { ctrlKey: true, shiftKey: true });
    expect(shifted.defaultPrevented).toBe(false);
    expect(lastPatch(onUpdate).rows[0][0]).toBe('<strong><em>Erin</em></strong>');

    const link = pressShortcut(cell, 'k', { ctrlKey: true });
    expect(link.defaultPrevented).toBe(true);
    const input = document.querySelector<HTMLInputElement>('#link-url');
    if (!input) throw new Error('No cell link dialog');
    act(() => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setValue?.call(input, '/news');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const confirm = document.querySelector<HTMLButtonElement>('button[data-confirm]');
    if (!confirm) throw new Error('No link confirm control');
    act(() => confirm.click());

    expect(cell.querySelector('a[href="/news"]')?.textContent).toBe('Erin');
    expect(lastPatch(onUpdate).rows[0][0]).toContain('<a href="/news">Erin</a>');
  });

  it('moves between cells with Tab and Shift+Tab and leaves the edges to normal focus order', async () => {
    render(TABLE);
    const firstHeader = richCell('Column 1 heading');
    const secondHeader = richCell('Column 2 heading');
    const pressTab = async (cell: HTMLElement, init: KeyboardEventInit = {}) => {
      const event = new KeyboardEvent('keydown', {
        key: 'Tab',
        bubbles: true,
        cancelable: true,
        ...init,
      });
      await act(async () => {
        cell.dispatchEvent(event);
        await Promise.resolve();
      });
      return event;
    };
    await act(async () => firstHeader.focus());

    const forward = await pressTab(firstHeader);
    expect(forward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(secondHeader);

    const backward = await pressTab(secondHeader, { shiftKey: true });
    expect(backward.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(firstHeader);

    const edgeBack = await pressTab(firstHeader, { shiftKey: true });
    expect(edgeBack.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(firstHeader);

    const lastCell = richCell('Row 3 column 3');
    await act(async () => lastCell.focus());
    const edgeForward = await pressTab(lastCell);
    expect(edgeForward.defaultPrevented).toBe(false);
    expect(document.activeElement).toBe(lastCell);

    const ctrlTab = await pressTab(firstHeader, { ctrlKey: true });
    expect(ctrlTab.defaultPrevented).toBe(false);
  });

  it('focuses the cell formatting toolbar with F10', async () => {
    render(TABLE);
    const cell = richCell('Column 1 heading');
    expect(cell.getAttribute('aria-keyshortcuts')).toBe('F10');
    selectCellContents(cell);
    const bold = button('Bold');
    await act(async () => {
      const event = new KeyboardEvent('keydown', {
        key: 'F10',
        bubbles: true,
        cancelable: true,
      });
      cell.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      await Promise.resolve();
    });
    expect(document.activeElement).toBe(bold);
    expect(container.querySelector('button[aria-label="Bold"]')).not.toBeNull();
  });

  it('applies underline, highlight, inline code and clear formatting to a cell', () => {
    const onUpdate = render({
      id: 'rich-cell',
      type: 'table',
      head: ['Name'],
      rows: [['<em>Erin</em>']],
    });
    const cell = richCell('Row 1 column 1');
    expect(cell.innerHTML).toBe('<em>Erin</em>');
    selectCellContents(cell);

    const underline = pressShortcut(cell, 'u', { ctrlKey: true });
    expect(underline.defaultPrevented).toBe(true);
    expect(lastPatch(onUpdate).rows[0][0]).toBe('<u><em>Erin</em></u>');

    const click = (label: string) => {
      selectCellContents(cell);
      const control = container.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
      if (!control) throw new Error(`No ${label} control`);
      act(() => {
        control.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      });
    };

    click('Highlight');
    expect(lastPatch(onUpdate).rows[0][0]).toBe('<mark><u><em>Erin</em></u></mark>');
    click('Inline Code');
    expect(lastPatch(onUpdate).rows[0][0]).toBe('<code><mark><u><em>Erin</em></u></mark></code>');
    click('Clear formatting');
    expect(lastPatch(onUpdate).rows[0][0]).toBe('Erin');
    expect(
      serializeBlocks([{ id: 'rich-cell', type: 'table', head: ['Name'], ...lastPatch(onUpdate) }])
    ).toContain('<td>Erin</td>');
  });

  it('keeps the cell toolbar when focus moves to a format button', async () => {
    const onUpdate = render({ id: 'keys', type: 'table', head: ['Name'], rows: [['Erin']] });

    const cell = richCell('Row 1 column 1');
    selectCellContents(cell);

    const bold = container.querySelector<HTMLButtonElement>('button[aria-label="Bold"]');
    if (!bold) throw new Error('No Bold control');
    // Tabbing to the control must not unmount the control.
    await act(async () => bold.focus());
    expect(container.querySelector('button[aria-label="Bold"]')).not.toBeNull();

    await act(async () => {
      bold.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
      );
    });

    expect(lastPatch(onUpdate).rows[0][0]).toBe('<strong>Erin</strong>');
  });

  it('hides the cell toolbar when focus leaves the cell', async () => {
    render({ id: 'leave', type: 'table', head: ['Name', 'Role'], rows: [['Erin', 'Lead']] });

    const cell = richCell('Row 1 column 1');
    await act(async () => cell.focus());
    expect(container.querySelector('button[aria-label="Bold"]')).not.toBeNull();

    // The cell delete control is outside this cell, so focus has left it.
    await act(async () => button('Delete column 1').focus());
    expect(container.querySelector('button[aria-label="Bold"]')).toBeNull();
  });

  it('inserts an emoji from the cell toolbar and keeps the toolbar while the picker searches', async () => {
    const onUpdate = render({ id: 'emoji-cell', type: 'table', head: ['Name'], rows: [['Erin']] });

    const cell = richCell('Row 1 column 1');
    selectCellContents(cell);

    const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="Insert emoji"]');
    if (!trigger) throw new Error('No cell emoji control');
    await act(async () => {
      trigger.click();
    });
    const picker = document.querySelector<HTMLElement>('[data-emoji-picker]');
    const search = picker?.querySelector<HTMLInputElement>('input[aria-label="Search emoji"]');
    // Focus moving into the portalled picker is still this cell's edit.
    await act(async () => search?.focus());
    expect(container.querySelector('button[aria-label="Bold"]')).not.toBeNull();

    const option = picker?.querySelector<HTMLButtonElement>(
      '[data-emoji-option][aria-label="grinning face emoji"]'
    );
    if (!option) throw new Error('No emoji option');
    await act(async () => {
      option.click();
    });

    const patch = lastPatch(onUpdate);
    expect(patch.rows[0][0]).toBe('😀');
    expect(
      serializeBlocks([{ id: 'emoji-cell', type: 'table', head: ['Name'], ...patch }])
    ).toContain('<td>😀</td>');
  });

  it('adds a link inside a cell from the cell toolbar', () => {
    const onUpdate = render({ id: 'linked', type: 'table', head: ['Name'], rows: [['Erin']] });

    const cell = richCell('Row 1 column 1');
    selectCellContents(cell);

    const linkButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Insert link"]'
    );
    if (!linkButton) throw new Error('No cell link control');
    act(() =>
      linkButton.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }))
    );

    const input = document.querySelector<HTMLInputElement>('#link-url');
    if (!input) throw new Error('No link dialog');
    act(() => {
      const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setValue?.call(input, '/news');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const confirm = document.querySelector<HTMLButtonElement>('button[data-confirm]');
    if (!confirm) throw new Error('No link confirm control');
    act(() => confirm.click());

    const patch = lastPatch(onUpdate);
    expect(patch.rows[0][0]).toBe('<a href="/news">Erin</a>');
    expect(serializeBlocks([{ id: 'linked', type: 'table', head: ['Name'], ...patch }])).toContain(
      '<td><a href="/news">Erin</a></td>'
    );
  });

  it('shows and deletes a column that a short header used to hide', () => {
    const onUpdate = render({ id: 'ragged', type: 'table', head: ['A'], rows: [['1', '2']] });

    // The second cell is real data. The editor must render a heading and a
    // cell for it, or the writer cannot see or remove it.
    expect(container.querySelectorAll('th [contenteditable="true"]')).toHaveLength(2);
    expect(container.querySelectorAll('tbody [contenteditable="true"]')).toHaveLength(2);
    expect(
      container.querySelector<HTMLElement>(
        '[contenteditable="true"][aria-label="Column 2 heading"]'
      )?.innerHTML
    ).toBe('');

    select('Column to delete', 1);
    confirm('Delete column 2');

    expect(onUpdate).toHaveBeenCalledWith('ragged', { head: ['A'], rows: [['1']] }, null);
  });
});
