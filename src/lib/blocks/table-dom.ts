/**
 * The HTML table's own rows, never a nested table's.
 *
 * `querySelectorAll('tbody tr')` walks descendants, so a table inside a cell
 * contributes its rows to the outer table. Every save then duplicates them.
 * `HTMLTableElement` exposes the same boundary directly: `tBodies` holds this
 * table's sections, and each section's `rows` holds only its own rows.
 */
export function tableBodyRows(table: HTMLTableElement): HTMLTableRowElement[] {
  return Array.from(table.tBodies).flatMap((body) => Array.from(body.rows));
}

/** The header rows belonging to this table, not to a table nested in a cell. */
export function tableHeadRows(table: HTMLTableElement): HTMLTableRowElement[] {
  return table.tHead ? Array.from(table.tHead.rows) : [];
}
