'use client';

import { Plus } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import {
  type Block,
  type ContentBlock,
  type InsertableBlockType,
  MAX_ROW_COLUMNS,
  MIN_ROW_COLUMNS,
  moveRowColumn,
  type RowBlock,
  rowColumnRemovalTarget,
  updateRowLeaf,
} from '@/lib/blocks';
import { StudioSection } from '../ui';
import { RowColumnCard } from './RowColumnCard';

/** The Remove control's accessible name, including where its blocks will go. */
function removeColumnLabel(columns: RowBlock['columns'], columnIndex: number): string {
  const label = `Remove column ${columnIndex + 1} of ${columns.length}`;
  const removal = rowColumnRemovalTarget(columns, columnIndex);
  return removal ? `${label}; its blocks move into the column on its ${removal.side}` : label;
}

export interface RowEditorCanvasProps {
  row: Extract<Block, { type: 'row' }>;
  setCurrentBlock: (block: Block) => void;
  /** Append an empty column, keeping every existing column where it is. */
  onAddColumn: () => void;
  /** Remove the column at this position; the studio owns the merge. */
  onRemoveColumn: (columnIndex: number) => void;
  onAddBlock: (columnIndex: number, kind: InsertableBlockType) => void;
  /**
   * Move a block to an index within its own column.
   *
   * One operation for the drag and for the arrow keys, so the two halves of the
   * same control cannot disagree about what a move is — and neither can leave
   * an undo step the other does not.
   */
  onReorderBlock: (columnIndex: number, blockId: string, targetIndex: number) => void;
  onRemoveBlock: (blockId: string) => void;
}

/**
 * The row's own editor: columns, the blocks inside them, and their order.
 *
 * A nested block is edited *here*, inside the row, rather than by promoting it
 * to the page selection. Promotion would mean the row's style studios — the
 * reason the row is selected — disappeared the moment an author clicked its
 * text, and the author would have to find the row again to give it a
 * background. The sub-panel keeps the row selected and still offers the full
 * leaf editor, through the same component the page-level leaf uses.
 *
 * This shell owns state and composition only. `RowColumnCard` owns one column,
 * `RowBlockRow` owns one nested block, and `moveRowColumn`/`updateRowLeaf` are
 * pure model transforms. The surface adapter passes the row and its writes.
 */
export function RowEditorCanvas({
  row,
  setCurrentBlock,
  onAddColumn,
  onRemoveColumn,
  onAddBlock,
  onReorderBlock,
  onRemoveBlock,
}: RowEditorCanvasProps) {
  const addBlockId = useId();
  const floorHintId = useId();
  const addColumnRef = useRef<HTMLButtonElement>(null);
  const removeColumnButtons = useRef(new Map<string, HTMLButtonElement>());
  const pendingFocus = useRef<{ afterCount: number; columnId: string | null } | null>(null);
  const [editingLeafId, setEditingLeafId] = useState<string | null>(null);
  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);
  const [draggingColumnIndex, setDraggingColumnIndex] = useState<number | null>(null);
  const [dragOverColumnIndex, setDragOverColumnIndex] = useState<number | null>(null);

  const columnCount = row.columns.length;
  const canRemoveColumn = columnCount > MIN_ROW_COLUMNS;

  /*
   * A removal unmounts the control that was focused, so the surviving target is
   * recorded before the edit and claimed in a layout effect, before paint. The
   * expected count makes the handoff belong to the removal that set it: a
   * rejected removal is discarded rather than spent on a later Add. A null id
   * is the floor, where Add is the only enabled action and describes the hint.
   */
  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (!pending) return;
    pendingFocus.current = null;
    if (columnCount !== pending.afterCount) return;
    const target = pending.columnId ? removeColumnButtons.current.get(pending.columnId) : null;
    (target ?? addColumnRef.current)?.focus();
  }, [columnCount]);

  const removeColumn = (columnIndex: number) => {
    const removal = rowColumnRemovalTarget(row.columns, columnIndex);
    if (!removal) return;
    pendingFocus.current = {
      afterCount: columnCount - 1,
      columnId: removal.focusColumnId,
    };
    onRemoveColumn(columnIndex);
  };

  const moveColumn = (fromIndex: number, toIndex: number) => {
    const next = moveRowColumn(row.columns, fromIndex, toIndex);
    if (!next) return;
    setCurrentBlock({ ...row, columns: next });
  };

  const updateLeaf = (blockId: string, next: ContentBlock) => {
    setCurrentBlock({ ...row, columns: updateRowLeaf(row.columns, blockId, next) });
  };

  return (
    <div className="space-y-4" data-testid="row-editor-canvas" data-surface="inspector">
      <StudioSection
        title="Row Layout"
        badge={`${columnCount} ${columnCount === 1 ? 'column' : 'columns'}`}
        description="A row lays blocks side by side. Columns hold one level of blocks; a row cannot nest inside a row."
        action={
          <div className="flex items-center gap-1">
            <span className="min-w-6 text-center font-mono text-xs font-bold text-accent-gold">
              {columnCount}
            </span>
            <button
              ref={addColumnRef}
              type="button"
              aria-label="Add column"
              aria-describedby={canRemoveColumn ? undefined : floorHintId}
              title={
                columnCount < MAX_ROW_COLUMNS
                  ? 'Add a column'
                  : `A row holds at most ${MAX_ROW_COLUMNS} columns`
              }
              disabled={columnCount >= MAX_ROW_COLUMNS}
              onClick={onAddColumn}
              className="inline-flex size-6 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus size={12} />
            </button>
          </div>
        }
      >
        {/*
          Stacked, not side by side: the inspector is ~380px wide, and three
          grid cells in it are three one-word columns. The layout is shown in
          the mini preview above; the editor is where each column is read and
          filled, and the column cards are what make that legible at this width.
        */}
        {!canRemoveColumn && (
          <p
            id={floorHintId}
            className="rounded-lg border border-white/10 bg-white/[0.03] px-2 py-1.5 text-[10px] leading-relaxed text-slate-400"
          >
            A row needs at least one column. Add a column to enable removal.
          </p>
        )}
        <div className="space-y-2">
          {row.columns.map((column, columnIndex) => (
            <RowColumnCard
              key={column.id}
              column={column}
              columnIndex={columnIndex}
              columnCount={columnCount}
              canRemoveColumn={canRemoveColumn}
              removeLabel={removeColumnLabel(row.columns, columnIndex)}
              removeColumnRef={(node) => {
                if (node) removeColumnButtons.current.set(column.id, node);
                else removeColumnButtons.current.delete(column.id);
              }}
              draggingColumnIndex={draggingColumnIndex}
              dragOverColumnIndex={dragOverColumnIndex}
              onColumnDragStart={setDraggingColumnIndex}
              onColumnDragEnd={() => {
                setDraggingColumnIndex(null);
                setDragOverColumnIndex(null);
              }}
              onColumnDragOver={setDragOverColumnIndex}
              onColumnDragLeave={(columnIndex) => {
                setDragOverColumnIndex((current) => (current === columnIndex ? null : current));
              }}
              onColumnDrop={(columnIndex) => {
                if (draggingColumnIndex === null) return;
                moveColumn(draggingColumnIndex, columnIndex);
                setDraggingColumnIndex(null);
                setDragOverColumnIndex(null);
              }}
              onMoveColumn={moveColumn}
              onRemoveColumn={removeColumn}
              onAddBlock={onAddBlock}
              addBlockId={addBlockId}
              draggingBlockId={draggingBlockId}
              editingLeafId={editingLeafId}
              onBlockDragStart={setDraggingBlockId}
              onBlockDragEnd={() => setDraggingBlockId(null)}
              onBlockReorder={(blockId, targetIndex) =>
                onReorderBlock(columnIndex, blockId, targetIndex)
              }
              onToggleLeaf={(blockId) =>
                setEditingLeafId((current) => (current === blockId ? null : blockId))
              }
              onRemoveBlock={(blockId) => {
                if (editingLeafId === blockId) setEditingLeafId(null);
                onRemoveBlock(blockId);
              }}
              onLeafChange={updateLeaf}
            />
          ))}
        </div>
      </StudioSection>
    </div>
  );
}
