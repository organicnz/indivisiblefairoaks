'use client';

import { Columns3 } from 'lucide-react';
import { type Block, summaryLeafBlock } from '@/lib/blocks';

/**
 * A row as the admin document editor shows it.
 *
 * The card is a summary and an entry point, not a second row editor. The
 * editor itself is the shared `BlockContentStudio` row surface, opened by
 * `BlockEditor`; this card only names the columns and offers the composer link
 * on a surface that has one.
 */
export function RowBlockCard({
  block,
  composeHref,
  onEdit,
}: {
  block: Extract<Block, { type: 'row' }>;
  composeHref: string | null;
  onEdit: () => void;
}) {
  const count = block.columns.length;
  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <Columns3 size={13} aria-hidden="true" />
            Row · {count} {count === 1 ? 'column' : 'columns'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            A layout container. Edit its columns and nested blocks here.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-label={`Edit row with ${count} ${count === 1 ? 'column' : 'columns'}`}
            onClick={onEdit}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-primary bg-primary px-2.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-primary/90 focus-visible:ring-2 focus-visible:ring-primary"
          >
            Edit row
          </button>
          {composeHref ? (
            <a
              href={composeHref}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2.5 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:ring-2 focus-visible:ring-primary dark:hover:text-primary-on-dark"
            >
              Edit in Composer
            </a>
          ) : null}
        </div>
      </div>
      <div
        className="mt-3 grid gap-2"
        style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
      >
        {block.columns.map((column, columnIndex) => (
          <div
            key={column.id}
            className="min-w-0 rounded-lg border border-border bg-surface-card p-2"
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Column {columnIndex + 1}
            </p>
            {column.blocks.length === 0 ? (
              <p className="mt-1 text-xs italic text-muted-foreground">Empty column</p>
            ) : (
              <ul className="mt-1 space-y-1 text-xs text-foreground">
                {column.blocks.map((child) => (
                  <li key={child.id} className="line-clamp-2 break-words">
                    {summaryLeafBlock(child)}
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
