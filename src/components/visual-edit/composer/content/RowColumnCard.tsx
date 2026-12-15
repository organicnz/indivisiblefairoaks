'use client';

import { ChevronLeft, ChevronRight, Columns3, GripVertical, Trash2 } from 'lucide-react';
import {
  blockDefinitionView,
  type ContentBlock,
  type InsertableBlockType,
  type RowColumn,
} from '@/lib/blocks';
import { RowBlockRow } from './RowBlockRow';

/** What the add-block menu offers inside a column, in the row's usual order. */
const COLUMN_BLOCK_ORDER: readonly InsertableBlockType[] = [
  'paragraph',
  'heading',
  'bulletList',
  'orderedList',
  'quote',
  'callout',
  'code',
  'image',
  'button',
  'divider',
  'table',
];

const COLUMN_BLOCK_OPTIONS = COLUMN_BLOCK_ORDER.map((kind) => ({
  kind,
  label: blockDefinitionView(kind).label,
}));

export interface RowColumnCardProps {
  column: RowColumn;
  columnIndex: number;
  columnCount: number;
  canRemoveColumn: boolean;
  /** The Remove control's accessible name, computed from the whole row. */
  removeLabel: string;
  removeColumnRef: (node: HTMLButtonElement | null) => void;
  draggingColumnIndex: number | null;
  dragOverColumnIndex: number | null;
  onColumnDragStart: (index: number) => void;
  onColumnDragEnd: () => void;
  onColumnDragOver: (index: number) => void;
  onColumnDragLeave: (index: number) => void;
  onColumnDrop: (index: number) => void;
  onMoveColumn: (fromIndex: number, toIndex: number) => void;
  onRemoveColumn: (index: number) => void;
  onAddBlock: (columnIndex: number, kind: InsertableBlockType) => void;
  /** Base id for the add-block select; the column index makes it unique. */
  addBlockId: string;
  draggingBlockId: string | null;
  editingLeafId: string | null;
  onBlockDragStart: (blockId: string) => void;
  onBlockDragEnd: () => void;
  onBlockReorder: (blockId: string, targetIndex: number) => void;
  onToggleLeaf: (blockId: string) => void;
  onRemoveBlock: (blockId: string) => void;
  onLeafChange: (blockId: string, next: ContentBlock, intent?: string | null) => void;
}

/**
 * One column card: its header controls, its nested block rows, its empty state
 * and its add-block menu. Column reordering is a drag or the two arrows; both
 * call the same `onMoveColumn`, so they cannot describe a move differently.
 */
export function RowColumnCard({
  column,
  columnIndex,
  columnCount,
  canRemoveColumn,
  removeLabel,
  removeColumnRef,
  draggingColumnIndex,
  dragOverColumnIndex,
  onColumnDragStart,
  onColumnDragEnd,
  onColumnDragOver,
  onColumnDragLeave,
  onColumnDrop,
  onMoveColumn,
  onRemoveColumn,
  onAddBlock,
  addBlockId,
  draggingBlockId,
  editingLeafId,
  onBlockDragStart,
  onBlockDragEnd,
  onBlockReorder,
  onToggleLeaf,
  onRemoveBlock,
  onLeafChange,
}: RowColumnCardProps) {
  const draggingInColumn =
    draggingBlockId !== null && column.blocks.some((block) => block.id === draggingBlockId);

  return (
    <section
      aria-label={`Column ${columnIndex + 1}`}
      data-testid={`row-column-${columnIndex}`}
      onDragOver={(event) => {
        if (draggingColumnIndex === null || draggingColumnIndex === columnIndex) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        onColumnDragOver(columnIndex);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node)) return;
        onColumnDragLeave(columnIndex);
      }}
      onDrop={(event) => {
        if (draggingColumnIndex === null || draggingColumnIndex === columnIndex) return;
        event.preventDefault();
        onColumnDrop(columnIndex);
      }}
      className={`min-w-0 space-y-2 rounded-xl border p-2 transition-[border-color,background-color,box-shadow,opacity] duration-150 ${
        dragOverColumnIndex === columnIndex
          ? 'border-accent-gold/80 bg-accent-gold/5 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
          : draggingColumnIndex === columnIndex
            ? 'border-white/20 bg-white/[0.01] opacity-50'
            : 'border-white/10 bg-white/[0.03]'
      }`}
    >
      <div className="flex items-center justify-between gap-1">
        <span
          draggable={columnCount > 1}
          aria-hidden={columnCount > 1 ? true : undefined}
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData('text/plain', String(columnIndex));
            onColumnDragStart(columnIndex);
          }}
          onDragEnd={onColumnDragEnd}
          className={`flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider ${
            columnCount > 1
              ? 'cursor-grab select-none text-slate-300 hover:text-white active:cursor-grabbing touch-manipulation'
              : 'text-slate-400'
          }`}
          title={columnCount > 1 ? `Drag Column ${columnIndex + 1} to reorder` : undefined}
        >
          {columnCount > 1 && (
            <span aria-hidden className="cursor-grab text-slate-400 hover:text-white">
              <GripVertical size={11} />
            </span>
          )}
          <Columns3 size={10} className="text-accent-gold" />
          Column {columnIndex + 1}
        </span>
        <span className="flex items-center gap-1">
          <span className="text-[9px] text-slate-400">
            {column.blocks.length} {column.blocks.length === 1 ? 'block' : 'blocks'}
          </span>
          {columnCount > 1 && (
            <>
              <button
                type="button"
                aria-label={`Move column ${columnIndex + 1} left`}
                title={`Move column ${columnIndex + 1} left`}
                disabled={columnIndex === 0}
                onClick={() => onMoveColumn(columnIndex, columnIndex - 1)}
                className="inline-flex size-5 items-center justify-center rounded text-slate-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronLeft size={11} />
              </button>
              <button
                type="button"
                aria-label={`Move column ${columnIndex + 1} right`}
                title={`Move column ${columnIndex + 1} right`}
                disabled={columnIndex === columnCount - 1}
                onClick={() => onMoveColumn(columnIndex, columnIndex + 1)}
                className="inline-flex size-5 items-center justify-center rounded text-slate-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
              >
                <ChevronRight size={11} />
              </button>
            </>
          )}
          {/* A row-level control could only ever remove the last column. */}
          <button
            ref={removeColumnRef}
            type="button"
            aria-label={removeLabel}
            title={canRemoveColumn ? removeLabel : undefined}
            disabled={!canRemoveColumn}
            onClick={() => onRemoveColumn(columnIndex)}
            className="inline-flex size-5 items-center justify-center rounded text-slate-400 transition-colors hover:bg-rose-500/20 hover:text-rose-200 disabled:cursor-not-allowed disabled:opacity-30 cursor-pointer focus-visible:ring-1 focus-visible:ring-accent-gold"
          >
            <Trash2 size={11} />
          </button>
        </span>
      </div>

      {column.blocks.length === 0 ? (
        <p className="rounded-lg border border-dashed border-white/10 px-2 py-3 text-center text-[10px] leading-relaxed text-slate-400">
          Empty column. Add a block below.
        </p>
      ) : (
        <ul className="m-0 list-none space-y-1 p-0">
          {column.blocks.map((child, childIndex) => (
            <RowBlockRow
              key={child.id}
              block={child}
              index={childIndex}
              columnIndex={columnIndex}
              blockCount={column.blocks.length}
              draggingId={draggingBlockId}
              draggingInColumn={draggingInColumn}
              editing={editingLeafId === child.id}
              onDragStart={onBlockDragStart}
              onDragEnd={onBlockDragEnd}
              onReorder={onBlockReorder}
              onToggleEdit={onToggleLeaf}
              onRemove={onRemoveBlock}
              onLeafChange={(next, intent) => onLeafChange(child.id, next, intent)}
            />
          ))}
        </ul>
      )}

      <label htmlFor={`${addBlockId}-${columnIndex}`} className="sr-only">
        Add a block to column {columnIndex + 1}
      </label>
      <select
        id={`${addBlockId}-${columnIndex}`}
        aria-label={`Add a block to column ${columnIndex + 1}`}
        value=""
        onChange={(event) => {
          const kind = event.target.value as InsertableBlockType | '';
          if (kind) onAddBlock(columnIndex, kind);
        }}
        className="w-full cursor-pointer rounded-lg border border-white/10 bg-white/5 px-1.5 py-1 text-[10px] text-slate-200 focus:border-accent-gold/50 focus:outline-none"
      >
        <option value="">+ Add block…</option>
        {COLUMN_BLOCK_OPTIONS.map((option) => (
          <option key={option.kind} value={option.kind}>
            {option.label}
          </option>
        ))}
      </select>
    </section>
  );
}
