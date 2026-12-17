'use client';

import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { EditorTableCell } from '@/components/editor';
import { type TableData, tableColumnLabel } from '@/lib/blocks';
import type { TableEditorPreset } from './presets';

export interface TableDataStudioProps {
  normalized: TableData;
  preset: TableEditorPreset;
  onAddColumn: () => void;
  onUpdateHeader: (column: number, html: string, intent?: string | null) => void;
  onDeleteColumn: (column: number) => void;
  onReorderColumn: (from: number, to: number) => void;
  onMoveColumn: (from: number, direction: 'left' | 'right') => void;
  onAddRow: () => void;
  onUpdateCell: (row: number, column: number, html: string, intent?: string | null) => void;
  onDeleteRow: (row: number) => void;
  onReorderRow: (from: number, to: number) => void;
  onMoveRow: (from: number, direction: 'up' | 'down') => void;
}

/**
 * The inspector's visual data studio: column headers and data rows with drag
 * reorder, arrow controls and the shared two-step delete confirmation.
 */
export function TableDataStudio({
  normalized,
  preset,
  onAddColumn,
  onUpdateHeader,
  onDeleteColumn,
  onReorderColumn,
  onMoveColumn,
  onAddRow,
  onUpdateCell,
  onDeleteRow,
  onReorderRow,
  onMoveRow,
}: TableDataStudioProps) {
  const [draggingRowIndex, setDraggingRowIndex] = useState<number | null>(null);
  const [draggingColIndex, setDraggingColIndex] = useState<number | null>(null);
  const head = normalized.head;
  const rows = normalized.rows;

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
    <div className="space-y-4">
      <TableStudioSection
        title="Table Columns"
        badge={`${head.length} ${head.length === 1 ? 'col' : 'cols'}`}
        description="Manage headers. Deleting a column removes it and aligns all row data atomically."
        action={
          <button
            type="button"
            onClick={onAddColumn}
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
                if (from !== null && from !== col.colIdx) onReorderColumn(from, col.colIdx);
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
                onChange={(html, intent) => onUpdateHeader(col.colIdx, html, intent)}
                placeholder={`Column ${col.colIdx + 1}`}
                placeholderClassName="text-white/30"
                ariaLabel={`Column ${col.colIdx + 1} header`}
                wrapperClassName="min-w-0 flex-1"
                className={preset.headerCell}
              />
              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onMoveColumn(col.colIdx, 'left')}
                  disabled={col.colIdx === 0}
                  aria-label={`Move column ${col.colIdx + 1} left`}
                  className={preset.select}
                >
                  <ChevronLeft size={11} />
                </button>
                <button
                  type="button"
                  onClick={() => onMoveColumn(col.colIdx, 'right')}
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
                  onConfirm={() => onDeleteColumn(col.colIdx)}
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
            onClick={onAddRow}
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
                    onReorderRow(from, rowItem.rowIdx);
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
                      onClick={() => onMoveRow(rowItem.rowIdx, 'up')}
                      disabled={rowItem.rowIdx === 0}
                      aria-label={`Move row ${rowItem.rowIdx + 1} up`}
                      className={preset.select}
                    >
                      <ChevronUp size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onMoveRow(rowItem.rowIdx, 'down')}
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
                      onConfirm={() => onDeleteRow(rowItem.rowIdx)}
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
                          onUpdateCell(rowItem.rowIdx, cell.colIdx, html, intent)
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
