import { stripTags, type TableData } from '@/lib/blocks';

/**
 * Pure view-model helpers for the shared table editor.
 *
 * `src/lib/blocks/table-ops.ts` owns the table data mutations. This module owns
 * the small rules the editor surfaces layer on top: delete-select positions,
 * clamping a remembered selection to the current table size, and the raw CSV
 * text round-trip. Keeping them here lets the inline toolbar, the inspector
 * studio and their tests share one definition without mounting React.
 */

export interface TablePositionOption {
  key: string;
  index: number;
}

/** Stable key + index pairs for the inline delete selects. */
export function tablePositionOptions(count: number): TablePositionOption[] {
  return Array.from({ length: count }, (_, index) => ({
    key: `position-${index + 1}`,
    index,
  }));
}

/** Keep a remembered delete target on a row or column that still exists. */
export function clampTablePosition(index: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(index, count - 1));
}

/** The raw CSV view of the column headers, with inline tags removed. */
export function rawTableHeadValue(head: readonly string[]): string {
  return head.map(stripTags).join(', ');
}

/** Parse the raw CSV header input back into header cells. */
export function parseRawTableHead(value: string): string[] {
  return value
    .split(',')
    .map((cell) => cell.trim())
    .filter(Boolean);
}

/** The raw CSV view of the data rows, one row per line. */
export function rawTableRowsValue(rows: readonly (readonly string[])[]): string {
  return rows.map((row) => row.map(stripTags).join(', ')).join('\n');
}

/** Parse the raw CSV rows input back into cell arrays. */
export function parseRawTableRows(value: string): string[][] {
  return value
    .split('\n')
    .filter((line) => line.trim())
    .map((line) => line.split(',').map((cell) => cell.trim()));
}

/** Merge a new raw header list into the normalized table without touching rows. */
export function withRawTableHead(normalized: TableData, rawValue: string): TableData {
  return { ...normalized, head: parseRawTableHead(rawValue) };
}

/** Merge new raw data rows into the normalized table without touching the head. */
export function withRawTableRows(normalized: TableData, rawValue: string): TableData {
  return { ...normalized, rows: parseRawTableRows(rawValue) };
}
