'use client';

import type { TableData } from '@/lib/blocks';
import {
  rawTableHeadValue,
  rawTableRowsValue,
  withRawTableHead,
  withRawTableRows,
} from './table-editor-model';

export interface TableRawCsvFieldsProps {
  normalized: TableData;
  tableHeadId: string;
  tableRowsId: string;
  onChange: (next: TableData, intent?: string | null) => void;
}

/**
 * The inspector's raw CSV escape hatch. It stores plain text only and warns
 * before the author replaces rich cell markup.
 */
export function TableRawCsvFields({
  normalized,
  tableHeadId,
  tableRowsId,
  onChange,
}: TableRawCsvFieldsProps) {
  const { head, rows } = normalized;
  return (
    <div className="space-y-3">
      <p className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-[10px] text-slate-400">
        Raw mode stores plain text. Saving from here removes bold, italic and links from every cell.
      </p>
      <div>
        <label htmlFor={tableHeadId} className="mb-1 block text-xs font-bold text-slate-300">
          Table Columns (plain text, comma-separated)
        </label>
        <input
          id={tableHeadId}
          value={rawTableHeadValue(head)}
          onChange={(event) => onChange(withRawTableHead(normalized, event.target.value))}
          placeholder="Date, Action, Organizer"
          className="w-full rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 transition-colors focus:border-accent-gold/50 focus:outline-none"
        />
      </div>
      <div>
        <label htmlFor={tableRowsId} className="mb-1 block text-xs font-bold text-slate-300">
          Table Data Rows (plain text, one row per line, comma-separated cells)
        </label>
        <textarea
          id={tableRowsId}
          rows={6}
          value={rawTableRowsValue(rows)}
          onChange={(event) => onChange(withRawTableRows(normalized, event.target.value))}
          placeholder={'Nov 5, General Election, Fair Oaks\nDec 12, Organizing Rally, Carmichael'}
          className="w-full rounded-xl border border-white/10 bg-white/5 p-3 font-mono text-xs leading-relaxed text-white placeholder:text-white/40 focus:border-accent-gold/50 focus:outline-none"
        />
      </div>
    </div>
  );
}
