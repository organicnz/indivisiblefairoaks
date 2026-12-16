'use client';

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Grid,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { EditorTableCell } from '@/components/editor';
import {
  addTableColumn,
  addTableRow,
  moveTableColumn,
  moveTableRow,
  normalizeTable,
  removeTableColumn,
  removeTableRow,
  stripTags,
  type TableData,
  tableColumnLabel,
  updateTableCell,
  updateTableHeader,
} from '@/lib/blocks';
import { TABLE_EDITOR_PRESETS, type TableEditorSurface } from './presets';

/**
 * Delete selects mirror table positions: the value is the index and the options
 * hold no state, so count and position form a stable key without a suppression.
 */
function positionOptions(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    key: `position-${index + 1}`,
    index,
  }));
}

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
 * selects, while the inspector adds column and row studios, drag reorder and a
 * raw CSV escape hatch. Cell editing is the same `EditorTableCell` in both.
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
  const [draggingRowIndex, setDraggingRowIndex] = useState<number | null>(null);
  const [draggingColIndex, setDraggingColIndex] = useState<number | null>(null);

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
                value={Math.min(deleteColumn, head.length - 1)}
                onChange={(event) => setDeleteColumn(Number(event.target.value))}
                className={preset.select}
              >
                {positionOptions(head.length).map((option) => (
                  <option key={option.key} value={option.index}>
                    Column {option.index + 1}
                  </option>
                ))}
              </select>
              <ConfirmAction
                label={`Delete column ${Math.min(deleteColumn, head.length - 1) + 1}`}
                message={`Delete column ${Math.min(deleteColumn, head.length - 1) + 1} and its cells in every row?`}
                confirmLabel="Delete"
                danger
                idleClassName={preset.button}
                onConfirm={() => handleDeleteColumn(Math.min(deleteColumn, head.length - 1))}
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
                value={Math.min(deleteRow, rows.length - 1)}
                onChange={(event) => setDeleteRow(Number(event.target.value))}
                className={preset.select}
              >
                {positionOptions(rows.length).map((option) => (
                  <option key={option.key} value={option.index}>
                    Row {option.index + 1}
                  </option>
                ))}
              </select>
              <ConfirmAction
                label={`Delete row ${Math.min(deleteRow, rows.length - 1) + 1}`}
                message={`Delete row ${Math.min(deleteRow, rows.length - 1) + 1}?`}
                confirmLabel="Delete"
                danger
                idleClassName={preset.button}
                onConfirm={() => handleDeleteRow(Math.min(deleteRow, rows.length - 1))}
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

  const columnItems = head.map((colName, colIdx) => ({
    key: `col-head-pos-${colIdx}`,
    colName,
    label: tableColumnLabel(normalized, colIdx),
    colIdx,
  }));

  const rowItems = rows.map((row, rowIdx) => ({
    key: `table-row-pos-${rowIdx}`,
    row,
    rowIdx,
    cellFields: head.map((_, colIdx) => ({
      key: `table-cell-pos-${rowIdx}-${colIdx}`,
      colHeader: tableColumnLabel(normalized, colIdx),
      colIdx,
      value: row[colIdx] ?? '',
    })),
  }));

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
        <div className="space-y-4">
          <TableStudioSection
            title="Table Columns"
            badge={`${head.length} ${head.length === 1 ? 'col' : 'cols'}`}
            description="Manage headers. Deleting a column removes it and aligns all row data atomically."
            action={
              <button
                type="button"
                onClick={handleAddColumn}
                aria-label="Add table column"
                title="Add a column"
                className={preset.button}
              >
                <Plus size={11} />
                <span>Add Column</span>
              </button>
            }
          >
            <div className="space-y-2">
              {columnItems.map((col) => (
                <section
                  key={col.key}
                  aria-label={`Column ${col.colIdx + 1}`}
                  data-testid={`table-col-${col.colIdx}`}
                  onDragOver={(event) => {
                    event.preventDefault();
                    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const raw = event.dataTransfer?.getData('text/plain');
                    const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
                    const from = !Number.isNaN(parsed) ? parsed : draggingColIndex;
                    if (from !== null && from !== col.colIdx) handleReorderColumn(from, col.colIdx);
                    setDraggingColIndex(null);
                  }}
                  className={`flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] p-1.5 transition-[border-color,background-color,box-shadow] duration-150 ${
                    draggingColIndex === col.colIdx
                      ? 'border-accent-gold/80 bg-accent-gold/5 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                      : ''
                  }`}
                >
                  <span
                    draggable={head.length > 1}
                    aria-hidden="true"
                    title={`Drag Column #${col.colIdx + 1} to reorder`}
                    onDragStart={(event) => {
                      setDraggingColIndex(col.colIdx);
                      if (event.dataTransfer) {
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('text/plain', String(col.colIdx));
                      }
                    }}
                    onDragEnd={() => setDraggingColIndex(null)}
                    className="cursor-grab touch-manipulation p-0.5 text-slate-400 hover:text-white active:cursor-grabbing"
                  >
                    <GripVertical size={11} />
                  </span>
                  <span className="min-w-6 text-center font-mono text-[10px] font-bold text-accent-gold">
                    C{col.colIdx + 1}
                  </span>
                  <EditorTableCell
                    value={col.colName}
                    onChange={(html, intent) => handleUpdateColumnHeader(col.colIdx, html, intent)}
                    placeholder={`Column ${col.colIdx + 1}`}
                    placeholderClassName="text-white/30"
                    ariaLabel={`Column ${col.colIdx + 1} header`}
                    wrapperClassName="min-w-0 flex-1"
                    className={preset.headerCell}
                  />
                  <div className="flex items-center gap-0.5">
                    <button
                      type="button"
                      onClick={() => handleMoveColumn(col.colIdx, 'left')}
                      disabled={col.colIdx === 0}
                      aria-label={`Move column ${col.colIdx + 1} left`}
                      className={preset.select}
                    >
                      <ChevronLeft size={11} />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveColumn(col.colIdx, 'right')}
                      disabled={col.colIdx === head.length - 1}
                      aria-label={`Move column ${col.colIdx + 1} right`}
                      className={preset.select}
                    >
                      <ChevronRight size={11} />
                    </button>
                    <ConfirmAction
                      label={`Delete column ${col.colIdx + 1}`}
                      message={`Delete "${col.label}" and its data across all rows?`}
                      confirmLabel="Delete"
                      cancelLabel="Cancel"
                      danger
                      disabled={head.length <= 1}
                      idleClassName="inline-flex size-5 shrink-0 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer"
                      onConfirm={() => handleDeleteColumn(col.colIdx)}
                    >
                      <Trash2 size={11} />
                    </ConfirmAction>
                  </div>
                </section>
              ))}
            </div>
          </TableStudioSection>

          <TableStudioSection
            title="Table Data Rows"
            badge={`${rows.length} ${rows.length === 1 ? 'row' : 'rows'}`}
            description="Manage rows and table cells. Use Tab and Shift+Tab to move between cells. Drag rows to reorder, or delete with confirmation."
            action={
              <button
                type="button"
                onClick={handleAddRow}
                aria-label="Add table row"
                title="Add a row"
                className={preset.button}
              >
                <Plus size={11} />
                <span>Add Row</span>
              </button>
            }
          >
            {rows.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-xs text-slate-400">
                No data rows yet. Click &quot;Add Row&quot; to begin.
              </p>
            ) : (
              <ol className="m-0 max-h-[360px] list-none space-y-2 overflow-y-auto p-0 pr-1">
                {rowItems.map((rowItem) => (
                  <li
                    key={rowItem.key}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      const raw = event.dataTransfer?.getData('text/plain');
                      const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
                      const from = !Number.isNaN(parsed) ? parsed : draggingRowIndex;
                      if (from !== null && from !== rowItem.rowIdx) {
                        handleReorderRow(from, rowItem.rowIdx);
                      }
                      setDraggingRowIndex(null);
                    }}
                    className={`space-y-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-2 transition-opacity ${
                      draggingRowIndex === rowItem.rowIdx ? 'opacity-40' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between border-b border-white/5 pb-1">
                      <div className="flex items-center gap-1">
                        <span
                          draggable
                          aria-hidden="true"
                          title={`Drag Row #${rowItem.rowIdx + 1} to reorder`}
                          onDragStart={(event) => {
                            setDraggingRowIndex(rowItem.rowIdx);
                            if (event.dataTransfer) {
                              event.dataTransfer.effectAllowed = 'move';
                              event.dataTransfer.setData('text/plain', String(rowItem.rowIdx));
                            }
                          }}
                          onDragEnd={() => setDraggingRowIndex(null)}
                          className="cursor-grab touch-manipulation p-0.5 text-slate-400 hover:text-white active:cursor-grabbing"
                        >
                          <GripVertical size={11} />
                        </span>
                        <span className="font-mono text-[10px] font-bold text-slate-400">
                          Row #{rowItem.rowIdx + 1}
                        </span>
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveRow(rowItem.rowIdx, 'up')}
                          disabled={rowItem.rowIdx === 0}
                          aria-label={`Move row ${rowItem.rowIdx + 1} up`}
                          className={preset.select}
                        >
                          <ChevronUp size={12} />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveRow(rowItem.rowIdx, 'down')}
                          disabled={rowItem.rowIdx === rows.length - 1}
                          aria-label={`Move row ${rowItem.rowIdx + 1} down`}
                          className={preset.select}
                        >
                          <ChevronDown size={12} />
                        </button>
                        <ConfirmAction
                          label={`Delete row ${rowItem.rowIdx + 1}`}
                          message={`Delete Row #${rowItem.rowIdx + 1}?`}
                          confirmLabel="Delete"
                          cancelLabel="Cancel"
                          danger
                          idleClassName="inline-flex size-5 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer"
                          onConfirm={() => handleDeleteRow(rowItem.rowIdx)}
                        >
                          <Trash2 size={12} />
                        </ConfirmAction>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {rowItem.cellFields.map((cell) => (
                        <div key={cell.key} className="flex items-center gap-1.5">
                          <span
                            className="w-20 truncate text-[9px] font-medium text-slate-400"
                            title={cell.colHeader}
                          >
                            {cell.colHeader}:
                          </span>
                          <EditorTableCell
                            value={cell.value}
                            onChange={(html, intent) =>
                              handleUpdateCell(rowItem.rowIdx, cell.colIdx, html, intent)
                            }
                            ariaLabel={`Row ${rowItem.rowIdx + 1} ${cell.colHeader}`}
                            wrapperClassName="min-w-0 flex-1"
                            className={preset.cell}
                          />
                        </div>
                      ))}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </TableStudioSection>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-[10px] text-slate-400">
            Raw mode stores plain text. Saving from here removes bold, italic and links from every
            cell.
          </p>
          <div>
            <label htmlFor={headId} className="mb-1 block text-xs font-bold text-slate-300">
              Table Columns (plain text, comma-separated)
            </label>
            <input
              id={headId}
              value={head.map(stripTags).join(', ')}
              onChange={(event) =>
                onChange({
                  ...normalized,
                  head: event.target.value
                    .split(',')
                    .map((value) => value.trim())
                    .filter(Boolean),
                })
              }
              placeholder="Date, Action, Organizer"
              className="w-full rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs text-white placeholder:text-white/30 transition-colors focus:border-accent-gold/50 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor={rowsId} className="mb-1 block text-xs font-bold text-slate-300">
              Table Data Rows (plain text, one row per line, comma-separated cells)
            </label>
            <textarea
              id={rowsId}
              rows={6}
              value={rows.map((row) => row.map(stripTags).join(', ')).join('\n')}
              onChange={(event) =>
                onChange({
                  ...normalized,
                  rows: event.target.value
                    .split('\n')
                    .filter((line) => line.trim())
                    .map((line) => line.split(',').map((value) => value.trim())),
                })
              }
              placeholder={
                'Nov 5, General Election, Fair Oaks\nDec 12, Organizing Rally, Carmichael'
              }
              className="w-full rounded-xl border border-white/10 bg-white/5 p-3 font-mono text-xs leading-relaxed text-white placeholder:text-white/40 focus:border-accent-gold/50 focus:outline-none"
            />
          </div>
        </div>
      )}
    </div>
  );
}

function TableGrid({
  head,
  rows,
  preset,
  onUpdateHeader,
  onUpdateCell,
}: {
  head: string[];
  rows: string[][];
  preset: (typeof TABLE_EDITOR_PRESETS)[TableEditorSurface];
  onUpdateHeader: (colIndex: number, html: string, intent?: string | null) => void;
  onUpdateCell: (rowIndex: number, colIndex: number, html: string, intent?: string | null) => void;
}) {
  return (
    <section
      className="overflow-x-auto"
      // biome-ignore lint/a11y/noNoninteractiveTabindex: WAI-ARIA scrollable region, see AGENTS.md "Scrollable regions must be focusable"
      tabIndex={0}
      aria-label="Table block, scrollable. Use Tab and Shift+Tab to move between cells."
    >
      <table className="cw-table">
        <thead>
          <tr>
            {head.map((cell, colIndex) => (
              /* biome-ignore lint/suspicious/noArrayIndexKey: controlled input, no internal state */
              <th key={`h-${colIndex}`} className="align-top">
                <EditorTableCell
                  value={cell}
                  ariaLabel={`Column ${colIndex + 1} heading`}
                  placeholder={`Column ${colIndex + 1}`}
                  placeholderClassName="text-muted-foreground"
                  onChange={(html, intent) => onUpdateHeader(colIndex, html, intent)}
                  className={preset.headerCell}
                />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, rowIndex) => (
            /* biome-ignore lint/suspicious/noArrayIndexKey: controlled inputs, no internal state */
            <tr key={`r-${rowIndex}`}>
              {head.map((_, colIndex) => (
                /* biome-ignore lint/suspicious/noArrayIndexKey: controlled inputs, no internal state */
                <td key={`c-${colIndex}`} className="align-top">
                  <EditorTableCell
                    value={row[colIndex] ?? ''}
                    ariaLabel={`Row ${rowIndex + 1} column ${colIndex + 1}`}
                    onChange={(html, intent) => onUpdateCell(rowIndex, colIndex, html, intent)}
                    className={preset.cell}
                  />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function TableStudioSection({
  title,
  badge,
  description,
  action,
  children,
}: {
  title: string;
  badge: string;
  description: string;
  action: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-2 rounded-xl border border-white/10 bg-white/[0.02] p-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
              {title}
            </h3>
            <span className="rounded-full border border-white/10 bg-white/5 px-1.5 py-0.5 text-[9px] font-bold text-slate-400">
              {badge}
            </span>
          </div>
          <p className="mt-0.5 text-[10px] leading-snug text-slate-400">{description}</p>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
