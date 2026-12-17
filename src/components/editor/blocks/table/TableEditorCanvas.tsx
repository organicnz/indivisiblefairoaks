'use client';

import { FileText, Grid, Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import {
  addTableColumn,
  addTableRow,
  moveTableColumn,
  moveTableRow,
  normalizeTable,
  removeTableColumn,
  removeTableRow,
  type TableData,
  updateTableCell,
  updateTableHeader,
} from '@/lib/blocks';
import { TABLE_EDITOR_PRESETS, type TableEditorSurface } from './presets';
import { TableDataStudio } from './TableDataStudio';
import { TableGrid } from './TableGrid';
import { TableRawCsvFields } from './TableRawCsvFields';
import { clampTablePosition, tablePositionOptions } from './table-editor-model';

export interface TableEditorCanvasProps {
  surface: TableEditorSurface;
  table: TableData;
  /** `intent` is `null` for a discrete edit, a key for typing, or omitted. */
  onChange: (next: TableData, intent?: string | null) => void;
  tableHeadId?: string;
  tableRowsId?: string;
}

/**
 * The one table presentation for the inline document and the visual inspector.
 *
 * Both surfaces read and write the same normalized `TableData` through the same
 * operations in `lib/blocks/table-ops.ts`. The preset changes the chrome and
 * the extra affordances: the inline row has a compact toolbar and named delete
 * selects, while the inspector adds the column and row studios, drag reorder
 * and a raw CSV escape hatch. `TableGrid`, `TableDataStudio`, the raw CSV
 * fields and `table-editor-model` own those presentations and pure helpers.
 */
export function TableEditorCanvas({
  surface,
  table,
  onChange,
  tableHeadId,
  tableRowsId,
}: TableEditorCanvasProps) {
  const preset = TABLE_EDITOR_PRESETS[surface];
  const autoHeadId = useId();
  const autoRowsId = useId();
  const headId = tableHeadId ?? autoHeadId;
  const rowsId = tableRowsId ?? autoRowsId;
  const [editorMode, setEditorMode] = useState<'visual' | 'raw'>('visual');
  const [deleteColumn, setDeleteColumn] = useState(0);
  const [deleteRow, setDeleteRow] = useState(0);

  /**
   * Render the normalized table, not the raw arrays: a stored header can be
   * shorter than its widest row, and the extra cells must stay visible and
   * removable.
   */
  const normalized = normalizeTable(table);
  const head = normalized.head;
  const rows = normalized.rows;

  /**
   * Every structural edit runs through `src/lib/blocks/table-ops.ts`. Skip a
   * no-op so a refused delete never creates an undo step.
   */
  const apply = (next: TableData, intent: string | null = null) => {
    if (next.head === head && next.rows === rows) return;
    onChange(next, intent);
  };

  const handleAddColumn = () => apply(addTableColumn(normalized, `Column ${head.length + 1}`));
  const handleUpdateColumnHeader = (colIndex: number, text: string, intent?: string | null) =>
    apply(
      updateTableHeader(normalized, colIndex, text),
      intent === undefined ? `cell-head:${colIndex}` : intent
    );
  const handleDeleteColumn = (colIndex: number) => apply(removeTableColumn(normalized, colIndex));
  const handleReorderColumn = (fromIndex: number, toIndex: number) =>
    apply(moveTableColumn(normalized, fromIndex, toIndex));
  const handleMoveColumn = (fromIndex: number, direction: 'left' | 'right') => {
    const targetIndex = direction === 'left' ? fromIndex - 1 : fromIndex + 1;
    if (targetIndex < 0 || targetIndex >= head.length) return;
    handleReorderColumn(fromIndex, targetIndex);
  };

  const handleAddRow = () => apply(addTableRow(normalized));
  const handleUpdateCell = (
    rowIndex: number,
    colIndex: number,
    value: string,
    intent?: string | null
  ) =>
    apply(
      updateTableCell(normalized, rowIndex, colIndex, value),
      intent === undefined ? `cell:${rowIndex}:${colIndex}` : intent
    );
  const handleDeleteRow = (rowIndex: number) => apply(removeTableRow(normalized, rowIndex));
  const handleReorderRow = (fromIndex: number, toIndex: number) =>
    apply(moveTableRow(normalized, fromIndex, toIndex));
  const handleMoveRow = (fromIndex: number, direction: 'up' | 'down') => {
    const targetIndex = direction === 'up' ? fromIndex - 1 : fromIndex + 1;
    if (targetIndex < 0 || targetIndex >= rows.length) return;
    handleReorderRow(fromIndex, targetIndex);
  };

  if (surface === 'inline') {
    const selectedColumn = clampTablePosition(deleteColumn, head.length);
    const selectedRow = clampTablePosition(deleteRow, rows.length);
    return (
      <div
        data-testid="table-editor-canvas"
        data-surface="inline"
        data-table-editor-scope=""
        className={preset.root}
      >
        <div className={preset.toolbar}>
          <button
            type="button"
            aria-label="Add table column"
            onClick={handleAddColumn}
            className={preset.button}
          >
            <Plus size={12} aria-hidden="true" />
            <span>Add column</span>
          </button>
          <button
            type="button"
            aria-label="Add table row"
            onClick={handleAddRow}
            className={preset.button}
          >
            <Plus size={12} aria-hidden="true" />
            <span>Add row</span>
          </button>
          {/* Delete actions live above the grid so a two-step confirmation
              cannot deform a column by expanding a header cell. */}
          {head.length > 1 && (
            <span className="inline-flex items-center gap-1">
              <select
                aria-label="Column to delete"
                value={selectedColumn}
                onChange={(event) => setDeleteColumn(Number(event.target.value))}
                className={preset.select}
              >
                {tablePositionOptions(head.length).map((option) => (
                  <option key={option.key} value={option.index}>
                    Column {option.index + 1}
                  </option>
                ))}
              </select>
              <ConfirmAction
                label={`Delete column ${selectedColumn + 1}`}
                message={`Delete column ${selectedColumn + 1} and its cells in every row?`}
                confirmLabel="Delete"
                danger
                idleClassName={preset.button}
                onConfirm={() => handleDeleteColumn(selectedColumn)}
              >
                <Trash2 size={12} aria-hidden="true" />
                <span>Delete column</span>
              </ConfirmAction>
            </span>
          )}
          {rows.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <select
                aria-label="Row to delete"
                value={selectedRow}
                onChange={(event) => setDeleteRow(Number(event.target.value))}
                className={preset.select}
              >
                {tablePositionOptions(rows.length).map((option) => (
                  <option key={option.key} value={option.index}>
                    Row {option.index + 1}
                  </option>
                ))}
              </select>
              <ConfirmAction
                label={`Delete row ${selectedRow + 1}`}
                message={`Delete row ${selectedRow + 1}?`}
                confirmLabel="Delete"
                danger
                idleClassName={preset.button}
                onConfirm={() => handleDeleteRow(selectedRow)}
              >
                <Trash2 size={12} aria-hidden="true" />
                <span>Delete row</span>
              </ConfirmAction>
            </span>
          )}
        </div>
        <TableGrid
          head={head}
          rows={rows}
          preset={preset}
          onUpdateHeader={handleUpdateColumnHeader}
          onUpdateCell={handleUpdateCell}
        />
      </div>
    );
  }

  return (
    <div
      data-testid="table-editor-canvas"
      data-surface="inspector"
      data-table-editor-scope=""
      className={preset.root}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
          Table Data Studio
        </span>
        <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 p-0.5">
          <button
            type="button"
            onClick={() => setEditorMode('visual')}
            className={`flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[10px] font-bold transition-colors ${
              editorMode === 'visual'
                ? 'bg-accent-gold font-black text-ink-strong shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Grid size={11} />
            <span>Visual Elements</span>
          </button>
          <button
            type="button"
            onClick={() => setEditorMode('raw')}
            className={`flex cursor-pointer items-center gap-1 rounded px-2 py-1 text-[10px] font-bold transition-colors ${
              editorMode === 'raw'
                ? 'bg-accent-gold font-black text-ink-strong shadow-xs'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <FileText size={11} />
            <span>Raw CSV</span>
          </button>
        </div>
      </div>

      {editorMode === 'visual' ? (
        <TableDataStudio
          normalized={normalized}
          preset={preset}
          onAddColumn={handleAddColumn}
          onUpdateHeader={handleUpdateColumnHeader}
          onDeleteColumn={handleDeleteColumn}
          onReorderColumn={handleReorderColumn}
          onMoveColumn={handleMoveColumn}
          onAddRow={handleAddRow}
          onUpdateCell={handleUpdateCell}
          onDeleteRow={handleDeleteRow}
          onReorderRow={handleReorderRow}
          onMoveRow={handleMoveRow}
        />
      ) : (
        <TableRawCsvFields
          normalized={normalized}
          tableHeadId={headId}
          tableRowsId={rowsId}
          onChange={onChange}
        />
      )}
    </div>
  );
}
