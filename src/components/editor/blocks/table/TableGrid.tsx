'use client';

import { EditorTableCell } from '@/components/editor';
import type { TableEditorPreset } from './presets';

export interface TableGridProps {
  head: string[];
  rows: string[][];
  preset: TableEditorPreset;
  onUpdateHeader: (column: number, html: string, intent?: string | null) => void;
  onUpdateCell: (row: number, column: number, html: string, intent?: string | null) => void;
}

/**
 * The editable table grid shared by the inline document and the inspector's
 * live preview. Both surfaces pass their own preset classes and the same
 * `TableData` write callbacks.
 */
export function TableGrid({ head, rows, preset, onUpdateHeader, onUpdateCell }: TableGridProps) {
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
