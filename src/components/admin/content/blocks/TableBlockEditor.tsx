'use client';

import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { EditorTableCell } from '@/components/editor';
import {
  addTableColumn,
  addTableRow,
  type Block,
  normalizeTable,
  removeTableColumn,
  removeTableRow,
  type TableData,
  updateTableCell,
  updateTableHeader,
} from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import type { InlineBlockEditorProps } from './editor-props';

export function TableBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  const [deleteColumn, setDeleteColumn] = useState(0);
  const [deleteRow, setDeleteRow] = useState(0);

  if (block.type !== 'table') return null;

  /**
   * A stored table can have a header shorter than its widest row. Render the
   * normalized table, not the raw arrays: otherwise the extra cells are
   * invisible and the only column-delete control is disabled even though the
   * table has two columns. Every mutation below works on the same shape.
   */
  const table = normalizeTable(block);

  /**
   * Both surfaces edit tables through `src/lib/blocks/table-ops.ts`. This
   * wrapper drops a no-op so an invalid delete cannot create an undo step.
   */
  const apply = (next: TableData, intent: string | null = null) => {
    if (next.head === table.head && next.rows === table.rows) return;
    onUpdate(block.id, next as Partial<Block>, intent);
  };

  const columnIndex = Math.min(deleteColumn, Math.max(0, table.head.length - 1));
  const rowIndex = Math.min(deleteRow, Math.max(0, table.rows.length - 1));
  // Positional labels are unique, so they key the option lists without an
  // index key (the options hold no state; the controlled select owns position).
  const columnLabels = table.head.map((_, index) => `Column ${index + 1}`);
  const rowLabels = table.rows.map((_, index) => `Row ${index + 1}`);

  const controlClass =
    'inline-flex h-6 cursor-pointer items-center gap-1 rounded-lg border border-border px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-surface-card hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary';

  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => apply(addTableColumn(table, `Column ${table.head.length + 1}`))}
          className={controlClass}
        >
          <Plus size={12} aria-hidden="true" />
          <span>Add column</span>
        </button>
        <button type="button" onClick={() => apply(addTableRow(table))} className={controlClass}>
          <Plus size={12} aria-hidden="true" />
          <span>Add row</span>
        </button>
        {/* Delete actions live above the grid. A two-step confirmation inside a
            header cell expands the column and deforms the table. */}
        {table.head.length > 1 && (
          <span className="inline-flex items-center gap-1">
            <select
              aria-label="Column to delete"
              value={columnIndex}
              onChange={(event) => setDeleteColumn(Number(event.target.value))}
              className="h-6 rounded-lg border border-border bg-surface-card px-1.5 text-xs text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary"
            >
              {columnLabels.map((label, index) => (
                <option key={label} value={index}>
                  {label}
                </option>
              ))}
            </select>
            <ConfirmAction
              label={`Delete column ${columnIndex + 1}`}
              message={`Delete column ${columnIndex + 1} and its cells in every row?`}
              confirmLabel="Delete"
              danger
              idleClassName={controlClass}
              onConfirm={() => apply(removeTableColumn(table, columnIndex))}
            >
              <Trash2 size={12} aria-hidden="true" />
              <span>Delete column</span>
            </ConfirmAction>
          </span>
        )}
        {table.rows.length > 0 && (
          <span className="inline-flex items-center gap-1">
            <select
              aria-label="Row to delete"
              value={rowIndex}
              onChange={(event) => setDeleteRow(Number(event.target.value))}
              className="h-6 rounded-lg border border-border bg-surface-card px-1.5 text-xs text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary"
            >
              {rowLabels.map((label, index) => (
                <option key={label} value={index}>
                  {label}
                </option>
              ))}
            </select>
            <ConfirmAction
              label={`Delete row ${rowIndex + 1}`}
              message={`Delete row ${rowIndex + 1}?`}
              confirmLabel="Delete"
              danger
              idleClassName={controlClass}
              onConfirm={() => apply(removeTableRow(table, rowIndex))}
            >
              <Trash2 size={12} aria-hidden="true" />
              <span>Delete row</span>
            </ConfirmAction>
          </span>
        )}
      </div>
      <section
        className="overflow-x-auto"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: WAI-ARIA scrollable region, see AGENTS.md "Scrollable regions must be focusable"
        tabIndex={0}
        aria-label="Table block, scrollable"
      >
        <table className="cw-table">
          <thead>
            <tr>
              {/* A heading is a fully controlled cell editor: it holds no
                  internal state, so the column index is a correct and stable
                  key. The lint flags any index key, hence the suppression. */}
              {table.head.map((cell, colIndex) => (
                /* biome-ignore lint/suspicious/noArrayIndexKey: controlled input, no internal state */
                <th key={`h-${colIndex}`} className="align-top">
                  <EditorTableCell
                    value={cell}
                    ariaLabel={`Column ${colIndex + 1} heading`}
                    placeholder={`Column ${colIndex + 1}`}
                    placeholderClassName="text-muted-foreground"
                    onChange={(html) =>
                      // The intent is what makes undo coalesce. Keyed by cell,
                      // so two columns type as two steps.
                      apply(
                        updateTableHeader(table, colIndex, html),
                        `type:head:${block.id}:${colIndex}`
                      )
                    }
                    className="w-full min-w-24 rounded border border-border bg-surface-card px-2 py-1 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {/* Rows hold controlled cell editors only — see the header above. */}
            {table.rows.map((row, rowIndex) => (
              /* biome-ignore lint/suspicious/noArrayIndexKey: controlled inputs, no internal state */
              <tr key={`r-${rowIndex}`}>
                {table.head.map((_, colIndex) => (
                  /* biome-ignore lint/suspicious/noArrayIndexKey: controlled input, no internal state */
                  <td key={`c-${colIndex}`} className="align-top">
                    <EditorTableCell
                      value={row[colIndex] ?? ''}
                      ariaLabel={`Row ${rowIndex + 1} column ${colIndex + 1}`}
                      onChange={(html) =>
                        // Keyed by cell — see the header row's note.
                        apply(
                          updateTableCell(table, rowIndex, colIndex, html),
                          `type:cell:${block.id}:${rowIndex}:${colIndex}`
                        )
                      }
                      className="w-full min-w-24 rounded border border-border bg-surface-card px-2 py-1 text-sm focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
