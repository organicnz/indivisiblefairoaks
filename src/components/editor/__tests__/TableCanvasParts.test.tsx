// @vitest-environment jsdom-same-realm
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TABLE_EDITOR_PRESETS } from '@/components/editor/blocks/table/presets';
import { TableDataStudio } from '@/components/editor/blocks/table/TableDataStudio';
import { TableGrid } from '@/components/editor/blocks/table/TableGrid';
import { TableRawCsvFields } from '@/components/editor/blocks/table/TableRawCsvFields';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('table editor extracted parts', () => {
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

  it('renders the shared editable grid with accessible cell labels and preset classes', () => {
    const onUpdateHeader = vi.fn();
    const onUpdateCell = vi.fn();
    act(() => {
      root.render(
        <TableGrid
          head={['Event', 'Date']}
          rows={[['Rally', 'Nov 5']]}
          preset={TABLE_EDITOR_PRESETS.inline}
          onUpdateHeader={onUpdateHeader}
          onUpdateCell={onUpdateCell}
        />
      );
    });

    const region = container.querySelector('section');
    expect(region?.getAttribute('aria-label')).toContain('Table block, scrollable');
    expect(region?.getAttribute('tabindex')).toBe('0');
    expect(container.querySelectorAll('th')).toHaveLength(2);
    expect(container.querySelectorAll('tbody td')).toHaveLength(2);
    expect(container.querySelector('[contenteditable="true"]')?.textContent).toBe('Event');
  });

  it('parses raw CSV fields through the shared model on change', () => {
    const onChange = vi.fn();
    const normalized = { head: ['Event'], rows: [['Rally']] };
    act(() => {
      root.render(
        <TableRawCsvFields
          normalized={normalized}
          tableHeadId="head-id"
          tableRowsId="rows-id"
          onChange={onChange}
        />
      );
    });

    const head = container.querySelector<HTMLInputElement>('#head-id');
    expect(head?.value).toBe('Event');
    const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    act(() => {
      setValue?.call(head, 'Event, Date');
      head?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith({
      head: ['Event', 'Date'],
      rows: [['Rally']],
    });

    const rows = container.querySelector<HTMLTextAreaElement>('#rows-id');
    expect(rows?.value).toBe('Rally');
    const setTextareaValue = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      'value'
    )?.set;
    act(() => {
      setTextareaValue?.call(rows, 'Rally, Nov 5\nTown hall, Dec 12');
      rows?.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(onChange).toHaveBeenLastCalledWith({
      head: ['Event'],
      rows: [
        ['Rally', 'Nov 5'],
        ['Town hall', 'Dec 12'],
      ],
    });
  });

  it('renders the inspector data studio with column/row moves and add controls', () => {
    const onAddColumn = vi.fn();
    const onAddRow = vi.fn();
    const onMoveColumn = vi.fn();
    const onMoveRow = vi.fn();
    const noop = vi.fn();
    act(() => {
      root.render(
        <TableDataStudio
          normalized={{
            head: ['Event', 'Date'],
            rows: [
              ['Rally', 'Nov 5'],
              ['Town hall', 'Dec 12'],
            ],
          }}
          preset={TABLE_EDITOR_PRESETS.inspector}
          onAddColumn={onAddColumn}
          onUpdateHeader={noop}
          onDeleteColumn={noop}
          onReorderColumn={noop}
          onMoveColumn={onMoveColumn}
          onAddRow={onAddRow}
          onUpdateCell={noop}
          onDeleteRow={noop}
          onReorderRow={noop}
          onMoveRow={onMoveRow}
        />
      );
    });

    expect(container.textContent).toContain('Table Columns');
    expect(container.textContent).toContain('2 cols');
    expect(container.textContent).toContain('Table Data Rows');
    expect(container.textContent).toContain('2 rows');
    expect(container.querySelector('[data-testid="table-col-0"]')).not.toBeNull();

    act(() => {
      container.querySelector<HTMLButtonElement>('button[aria-label="Add table column"]')?.click();
      container.querySelector<HTMLButtonElement>('button[aria-label="Add table row"]')?.click();
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Move column 2 left"]')
        ?.click();
      container.querySelector<HTMLButtonElement>('button[aria-label="Move row 1 down"]')?.click();
    });
    expect(onAddColumn).toHaveBeenCalledTimes(1);
    expect(onAddRow).toHaveBeenCalledTimes(1);
    expect(onMoveColumn).toHaveBeenLastCalledWith(1, 'left');
    expect(onMoveRow).toHaveBeenLastCalledWith(0, 'down');
    expect(
      container.querySelector<HTMLButtonElement>('button[aria-label="Move column 1 left"]')
        ?.disabled
    ).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>('button[aria-label="Move row 1 up"]')?.disabled
    ).toBe(true);
    expect(
      container.querySelector<HTMLButtonElement>('button[aria-label="Move row 2 down"]')?.disabled
    ).toBe(true);
  });
});
