'use client';

import { Plus, Trash2 } from 'lucide-react';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { type Block, stripTags } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import type { InlineBlockEditorProps } from './editor-props';

export function TableBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'table') return null;

  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      {/*
        WAI-ARIA scrollable-region pattern. An `overflow-x-auto` box is no longer
        focusable in Chrome or Firefox, so a table wider than the editor could be
        scrolled with a mouse and not at all from the keyboard.

        Suppressed per element rather than for the file.
      */}
      <section
        className="overflow-x-auto"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: WAI-ARIA scrollable region, see AGENTS.md "Scrollable regions must be focusable"
        tabIndex={0}
        aria-label="Table block, scrollable"
      >
        <table className="cw-table">
          <thead>
            <tr>
              {/* A table cell is a fully controlled <input>: it holds no
                  internal state, so the column index is a correct and stable
                  key. The lint flags any index key, hence the suppression. */}
              {block.head.map((cell, colIndex) => (
                /* biome-ignore lint/suspicious/noArrayIndexKey: controlled input, no internal state */
                <th key={`h-${colIndex}`}>
                  <input
                    type="text"
                    value={stripTags(cell)}
                    aria-label={`Column ${colIndex + 1} heading`}
                    onChange={(e) => {
                      const head = [...block.head];
                      head[colIndex] = e.target.value;
                      // The intent is what makes undo coalesce. Keyed by cell,
                      // so two columns type as two steps.
                      onUpdate(
                        block.id,
                        { head } as Partial<Block>,
                        `type:head:${block.id}:${colIndex}`
                      );
                    }}
                    className="w-full min-w-24 rounded border border-border bg-surface-card px-2 py-1 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary"
                  />
                </th>
              ))}
              <th className="w-10">
                <button
                  type="button"
                  onClick={() =>
                    onUpdate(block.id, { head: [...block.head, 'New column'] } as Partial<Block>)
                  }
                  aria-label="Add column"
                  className="rounded px-1.5 py-1 text-muted-foreground transition-colors hover:bg-surface-card hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Plus size={14} aria-hidden="true" />
                </button>
              </th>
            </tr>
          </thead>
          <tbody>
            {/* Rows hold controlled inputs only — see the header above. */}
            {block.rows.map((row, rowIndex) => (
              /* biome-ignore lint/suspicious/noArrayIndexKey: controlled inputs, no internal state */
              <tr key={`r-${rowIndex}`}>
                {block.head.map((_, colIndex) => (
                  /* biome-ignore lint/suspicious/noArrayIndexKey: controlled input, no internal state */
                  <td key={`c-${colIndex}`}>
                    <input
                      type="text"
                      value={stripTags(row[colIndex] ?? '')}
                      aria-label={`Row ${rowIndex + 1} column ${colIndex + 1}`}
                      onChange={(e) => {
                        const rows = block.rows.map((r) => [...r]);
                        while (rows[rowIndex].length < block.head.length) rows[rowIndex].push('');
                        rows[rowIndex][colIndex] = e.target.value;
                        // Keyed by cell — see the header row's note.
                        onUpdate(
                          block.id,
                          { rows } as Partial<Block>,
                          `type:cell:${block.id}:${rowIndex}:${colIndex}`
                        );
                      }}
                      className="w-full min-w-24 rounded border border-border bg-surface-card px-2 py-1 text-sm focus-visible:ring-2 focus-visible:ring-primary"
                    />
                  </td>
                ))}
                <td>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdate(block.id, {
                        rows: [...block.rows, Array.from({ length: block.head.length }, () => '')],
                      } as Partial<Block>)
                    }
                    aria-label={`Add row ${rowIndex + 2}`}
                    className="rounded px-1.5 py-1 text-muted-foreground transition-colors hover:bg-surface-card hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <Plus size={14} aria-hidden="true" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {block.rows.length > 0 && (
        <ConfirmAction
          label="Remove last row"
          message="Delete the last row of this table?"
          confirmLabel="Delete"
          cancelLabel="Cancel"
          danger
          idleClassName="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-accent-red focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          onConfirm={() => onUpdate(block.id, { rows: block.rows.slice(0, -1) } as Partial<Block>)}
        >
          <Trash2 size={12} aria-hidden="true" />
          <span>Remove last row</span>
        </ConfirmAction>
      )}
    </div>
  );
}
