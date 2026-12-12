// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  addTableColumn,
  addTableRow,
  moveTableColumn,
  moveTableRow,
  normalizeTable,
  removeTableColumn,
  removeTableRow,
  tableColumnCount,
  tableColumnLabel,
  updateTableCell,
  updateTableHeader,
} from '@/lib/blocks/table-ops';

const TABLE = {
  head: ['Name', 'Role', 'Notes'],
  rows: [
    ['Erin', 'Lead', '<strong>first</strong>'],
    ['Ada', 'Organizer', ''],
    ['Sam', 'Volunteer', 'third'],
  ],
};

describe('table row and column operations', () => {
  it('counts columns by the widest row and pads a ragged table once', () => {
    const ragged = { head: ['A'], rows: [['1', '2'], ['3']] };
    expect(tableColumnCount(ragged)).toBe(2);
    expect(normalizeTable(ragged)).toEqual({
      head: ['A', ''],
      rows: [
        ['1', '2'],
        ['3', ''],
      ],
    });
  });

  it('returns the same table when it is already rectangular', () => {
    expect(normalizeTable(TABLE)).toBe(TABLE);
  });

  it('adds a column to the header and to every row, including short rows', () => {
    const next = addTableColumn({ head: ['A'], rows: [['1', '2']] }, 'C');
    // The header is padded to the widest row before the new column is added,
    // so column 2 keeps its cells and column 3 is new.
    expect(next).toEqual({
      head: ['A', '', 'C'],
      rows: [['1', '2', '']],
    });
  });

  it('deletes the named column from the header and every row', () => {
    expect(removeTableColumn(TABLE, 1)).toEqual({
      head: ['Name', 'Notes'],
      rows: [
        ['Erin', '<strong>first</strong>'],
        ['Ada', ''],
        ['Sam', 'third'],
      ],
    });
  });

  it('refuses to remove the last column', () => {
    const oneColumn = { head: ['Only'], rows: [['cell']] };
    expect(removeTableColumn(oneColumn, 0)).toBe(oneColumn);
  });

  it('ignores a column index outside the table', () => {
    expect(removeTableColumn(TABLE, 9)).toBe(TABLE);
    expect(moveTableColumn(TABLE, 0, 9)).toBe(TABLE);
  });

  it('moves a column with its header and every cell', () => {
    expect(moveTableColumn(TABLE, 2, 0)).toEqual({
      head: ['Notes', 'Name', 'Role'],
      rows: [
        ['<strong>first</strong>', 'Erin', 'Lead'],
        ['', 'Ada', 'Organizer'],
        ['third', 'Sam', 'Volunteer'],
      ],
    });
  });

  it('deletes a middle row, not only the last one', () => {
    const next = removeTableRow(TABLE, 1);
    expect(next.rows).toEqual([
      ['Erin', 'Lead', '<strong>first</strong>'],
      ['Sam', 'Volunteer', 'third'],
    ]);
    expect(next.head).toBe(TABLE.head);
    expect(removeTableRow(TABLE, 9)).toBe(TABLE);
  });

  it('moves a row to another position', () => {
    expect(moveTableRow(TABLE, 0, 2).rows).toEqual([TABLE.rows[1], TABLE.rows[2], TABLE.rows[0]]);
    expect(moveTableRow(TABLE, 0, 9)).toBe(TABLE);
  });

  it('adds an empty row at the current width', () => {
    const next = addTableRow(TABLE);
    expect(next.head).toBe(TABLE.head);
    expect(next.rows.at(-1)).toEqual(['', '', '']);
  });

  it('gives an empty table one column when a row is added', () => {
    expect(addTableRow({ head: [], rows: [] })).toEqual({ head: [''], rows: [['']] });
  });

  it('writes a cell and pads its row to the widest column', () => {
    const next = updateTableCell({ head: ['A', 'B'], rows: [['1']] }, 0, 1, '2');
    expect(next).toEqual({
      head: ['A', 'B'],
      rows: [['1', '2']],
    });
  });

  it('names a column in plain text for labels outside the cell', () => {
    expect(tableColumnLabel({ head: ['<strong>Name</strong>', ''], rows: [] }, 0)).toBe('Name');
    expect(tableColumnLabel({ head: [''], rows: [] }, 0)).toBe('Column 1');
    expect(tableColumnLabel({ head: [], rows: [] }, 0)).toBe('Column 1');
  });

  it('writes a header label without touching the rows', () => {
    const next = updateTableHeader(TABLE, 0, 'Attendee');
    expect(next.head).toEqual(['Attendee', 'Role', 'Notes']);
    expect(next.rows).toBe(TABLE.rows);
  });

  it('returns the same table for an unchanged cell or header', () => {
    expect(updateTableCell(TABLE, 0, 0, 'Erin')).toBe(TABLE);
    expect(updateTableHeader(TABLE, 0, 'Name')).toBe(TABLE);
    expect(updateTableCell(TABLE, 9, 0, 'x')).toBe(TABLE);
    expect(updateTableHeader(TABLE, 9, 'x')).toBe(TABLE);
  });
});
