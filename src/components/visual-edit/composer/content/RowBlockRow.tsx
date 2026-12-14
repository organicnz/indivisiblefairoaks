'use client';

import { ChevronDown, ChevronUp, GripVertical, Trash2 } from 'lucide-react';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { blockDefinitionView, type ContentBlock, stripTags } from '@/lib/blocks';
import { LeafContentStudio } from './LeafContentStudio';

/**
 * A nested block's row label.
 *
 * The text is the point: two paragraphs in a column are indistinguishable when
 * both read "Paragraph", so a block with copy is named by its copy and only an
 * empty one falls back to its type. The fallback is the shared definition's
 * label, not a second type table.
 */
function leafLabel(block: ContentBlock): string {
  const text = stripTags(
    block.type === 'image'
      ? block.alt || block.caption
      : block.type === 'button'
        ? block.label
        : block.type === 'table'
          ? block.head.join(' ')
          : 'html' in block
            ? block.html
            : block.type === 'code'
              ? block.text
              : ''
  )
    .replace(/\s+/g, ' ')
    .trim();
  if (text) return text.length > 48 ? `${text.slice(0, 48)}…` : text;
  return blockDefinitionView(block.type).label;
}

export interface RowBlockRowProps {
  block: ContentBlock;
  index: number;
  columnIndex: number;
  blockCount: number;
  /** The block being dragged anywhere in the row, or null. */
  draggingId: string | null;
  /** True when `draggingId` sits in this column, so a drop has a target. */
  draggingInColumn: boolean;
  editing: boolean;
  onDragStart: (blockId: string) => void;
  onDragEnd: () => void;
  onReorder: (blockId: string, targetIndex: number) => void;
  onToggleEdit: (blockId: string) => void;
  onRemove: (blockId: string) => void;
  onLeafChange: (next: ContentBlock) => void;
}

/**
 * One nested block inside a column: its drag handle, its name, the reorder and
 * delete controls, and the leaf editor it discloses.
 *
 * Reordering is within a column. A drag into another column has no target to
 * describe, so it is refused here rather than accepted and silently discarded.
 */
export function RowBlockRow({
  block,
  index,
  columnIndex,
  blockCount,
  draggingId,
  draggingInColumn,
  editing,
  onDragStart,
  onDragEnd,
  onReorder,
  onToggleEdit,
  onRemove,
  onLeafChange,
}: RowBlockRowProps) {
  return (
    <li
      data-testid={`row-block-${columnIndex}-${index}`}
      onDragOver={(event) => {
        if (!draggingId || draggingId === block.id || !draggingInColumn) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
      }}
      onDrop={(event) => {
        if (!draggingId || draggingId === block.id || !draggingInColumn) return;
        event.preventDefault();
        onReorder(draggingId, index);
        onDragEnd();
      }}
      className={`rounded-lg border border-white/10 bg-white/[0.04] ${
        draggingId === block.id ? 'opacity-40' : ''
      }`}
    >
      <div className="flex items-center gap-1 p-1">
        {/*
          Mouse drag, with the arrow keys beside it as the keyboard path. The
          handle is not a button: it has no action on click, and announcing one
          would promise keyboard support it does not have.
        */}
        <span
          draggable
          aria-hidden
          title={`Drag ${leafLabel(block)} to reorder`}
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            // Firefox will not start a native drag without data on the
            // transfer; the id is never read on drop (the component owns the
            // state), but its presence is what makes the gesture begin.
            event.dataTransfer.setData('text/plain', block.id);
            onDragStart(block.id);
          }}
          onDragEnd={onDragEnd}
          className="cursor-grab p-0.5 text-slate-400 hover:text-white active:cursor-grabbing touch-manipulation"
        >
          <GripVertical size={11} />
        </span>
        <button
          type="button"
          aria-expanded={editing}
          aria-label={`Edit ${leafLabel(block)} content`}
          onClick={() => onToggleEdit(block.id)}
          className={`min-w-0 flex-1 truncate rounded px-1.5 py-1 text-left text-[10px] transition-colors ${
            editing ? 'text-accent-gold' : 'text-slate-200 hover:bg-white/5 hover:text-white'
          }`}
        >
          <span className="font-mono text-[8px] uppercase tracking-wide text-slate-400">
            {blockDefinitionView(block.type).label}
          </span>{' '}
          {leafLabel(block)}
        </button>
        <button
          type="button"
          aria-label={`Move ${leafLabel(block)} up`}
          disabled={index === 0}
          onClick={() => onReorder(block.id, index - 1)}
          className="inline-flex size-5 items-center justify-center rounded text-slate-400 hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronUp size={12} />
        </button>
        <button
          type="button"
          aria-label={`Move ${leafLabel(block)} down`}
          disabled={index === blockCount - 1}
          onClick={() => onReorder(block.id, index + 1)}
          className="inline-flex size-5 items-center justify-center rounded text-slate-400 hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronDown size={12} />
        </button>
        <ConfirmAction
          label={`Delete ${leafLabel(block)}`}
          message={`Delete ${leafLabel(block)}?`}
          confirmLabel="Delete"
          cancelLabel="Cancel"
          danger
          idleClassName="inline-flex size-5 items-center justify-center rounded text-slate-400 hover:bg-rose-500/20 hover:text-rose-200 transition-colors cursor-pointer"
          onConfirm={() => onRemove(block.id)}
        >
          <Trash2 size={11} />
        </ConfirmAction>
      </div>
      {editing && (
        <div className="border-t border-white/10 p-2">
          <LeafContentStudio
            currentBlock={block}
            setCurrentBlock={(next) => {
              // The row bound in one line: a leaf editor has no row control, so
              // this only refuses a shape that could not have come from its
              // controls.
              if (next.type !== 'row') onLeafChange(next);
            }}
          />
        </div>
      )}
    </li>
  );
}
