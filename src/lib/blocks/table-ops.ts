import { stripTags } from './text';
import type { ContentBlock } from './types';

/** The table block's editable data. `head` is one label per column, `rows` is cell HTML. */
export type TableData = Pick<Extract<ContentBlock, { type: 'table' }>, 'head' | 'rows'>;

/**
 * The serializer's column rule: the widest row wins. The editor must use the
 * same rule or a table can look square in the composer and save ragged.
 */
export function tableColumnCount(table: TableData): number {
  return Math.max(table.head.length, ...table.rows.map((row) => row.length), 0);
}

/**
 * The plain-text name of a column, for labels outside the cell.
 *
 * A heading is cell HTML now, so a label, `title` or confirmation that printed
 * it raw would show `<strong>Name</strong>` to the writer.
 */
export function tableColumnLabel(table: TableData, column: number): string {
  return stripTags(table.head[column] ?? '').trim() || `Column ${column + 1}`;
}

/**
 * Pad the header and every row to the widest row. Returns the input object
 * unchanged when it is already rectangular, so callers can detect a no-op and
 * skip a model write (and an undo step).
 */
export function normalizeTable(table: TableData): TableData {
  const columns = tableColumnCount(table);
  if (columns === 0) return table;
  const isSquare =
    table.head.length === columns && table.rows.every((row) => row.length === columns);
  if (isSquare) return table;

  return {
    head: Array.from({ length: columns }, (_, index) => table.head[index] ?? ''),
    rows: table.rows.map((row) => Array.from({ length: columns }, (_, index) => row[index] ?? '')),
  };
}

/** Append a column to the header and to every row, padding rows that were short. */
export function addTableColumn(table: TableData, header = ''): TableData {
  const next = normalizeTable(table);
  return {
    head: [...next.head, header],
    rows: next.rows.map((row) => [...row, '']),
  };
}

/**
 * Remove one column from the header and from every row. The last column stays:
 * a table with no columns cannot be edited or rendered.
 */
export function removeTableColumn(table: TableData, column: number): TableData {
  const next = normalizeTable(table);
  if (next.head.length <= 1 || column < 0 || column >= next.head.length) return table;

  return {
    head: next.head.filter((_, index) => index !== column),
    rows: next.rows.map((row) => row.filter((_, index) => index !== column)),
  };
}

/** Move a column to another position, carrying its cells in every row. */
export function moveTableColumn(table: TableData, from: number, to: number): TableData {
  const next = normalizeTable(table);
  if (from === to || from < 0 || to < 0 || from >= next.head.length || to >= next.head.length) {
    return table;
  }

  const head = [...next.head];
  const [movedHead] = head.splice(from, 1);
  head.splice(to, 0, movedHead);

  const rows = next.rows.map((row) => {
    const cells = [...row];
    const [movedCell] = cells.splice(from, 1);
    cells.splice(to, 0, movedCell);
    return cells;
  });

  return { head, rows };
}

/** Rewrite one header label. */
export function updateTableHeader(table: TableData, column: number, value: string): TableData {
  const columns = tableColumnCount(table);
  if (column < 0 || column >= columns || table.head[column] === value) return table;

  const head = Array.from({ length: columns }, (_, index) => table.head[index] ?? '');
  head[column] = value;
  return { head, rows: table.rows };
}

/** Append an empty row. An empty table gains a header cell so the row has a column. */
export function addTableRow(table: TableData): TableData {
  const next = normalizeTable(table);
  const head = next.head.length > 0 ? next.head : [''];
  return {
    head,
    rows: [...next.rows, Array.from({ length: head.length }, () => '')],
  };
}

/** Remove the row at `row`, not only the last one. */
export function removeTableRow(table: TableData, row: number): TableData {
  if (row < 0 || row >= table.rows.length) return table;
  return { head: table.head, rows: table.rows.filter((_, index) => index !== row) };
}

/** Move a whole row to another position. */
export function moveTableRow(table: TableData, from: number, to: number): TableData {
  if (from === to || from < 0 || to < 0 || from >= table.rows.length || to >= table.rows.length) {
    return table;
  }

  const rows = [...table.rows];
  const [moved] = rows.splice(from, 1);
  rows.splice(to, 0, moved);
  return { head: table.head, rows };
}

/**
 * Write one cell. A short row is padded to the table's column count first, so
 * the serializer and the editor agree on which column an edit addressed.
 */
export function updateTableCell(
  table: TableData,
  row: number,
  column: number,
  value: string
): TableData {
  if (row < 0 || row >= table.rows.length) return table;

  const columns = tableColumnCount(table);
  if (column < 0 || column >= columns) return table;

  const current = table.rows[row];
  if (current[column] === value && current.length === columns) return table;

  const rows = table.rows.map((cells, index) => {
    if (index !== row) return cells;
    const next = Array.from({ length: columns }, (_, cell) => cells[cell] ?? '');
    next[column] = value;
    return next;
  });

  return { head: table.head, rows };
}
