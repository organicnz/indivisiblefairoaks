'use client';

import { ChevronDown, ChevronUp, Copy, GripVertical, Plus, Trash2 } from 'lucide-react';
import type { DragEvent } from 'react';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import type { Block } from '@/lib/blocks';
import { type BlockKind, definitionFor } from './block-definitions';

export interface BlockToolbarProps {
  block: Block;
  isFirst: boolean;
  isLast: boolean;
  onOpenSlash: () => void;
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void;
  onDragEnd: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/**
 * The controls that belong to a block row, not to its content.
 *
 * They live beside the block rather than in it because every block type needs
 * the same five actions and none of them should re-implement the chrome.
 *
 * `hover-capable:` gates the reveal. Tailwind v4's `group-hover` is
 * `@media (hover: hover)` underneath, so on a touch device the whole row stayed
 * at `opacity: 0` while remaining clickable and still in the tab order —
 * invisible controls an author could hit by accident and had to Tab to with no
 * visual feedback. Reveal on hover-capable devices only, and on focus-within
 * for everyone. `focus-within` is also what makes the drag grip reachable: it
 * is inside this row, so without it a keyboard user would Tab to a button they
 * cannot see.
 */
export function BlockToolbar({
  block,
  isFirst,
  isLast,
  onOpenSlash,
  onDragStart,
  onDragEnd,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
}: BlockToolbarProps) {
  const isRow = block.type === 'row';
  const reorderLabel = isRow
    ? 'row'
    : definitionFor((block.type === 'unsupported' ? 'paragraph' : block.type) as BlockKind).label;

  return (
    <>
      <div className="absolute -left-1 top-1 flex items-center gap-0.5 transition-opacity focus-within:opacity-100 hover-capable:opacity-0 hover-capable:group-hover:opacity-100">
        {/* A row has no leaf editor. The slash menu converts the block it
            opened on, so offering it here would replace the whole layout with a
            paragraph in one click. */}
        {!isRow && (
          <button
            type="button"
            onClick={onOpenSlash}
            aria-label="Insert or change block"
            title="Add or change block"
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-muted hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Plus size={14} aria-hidden="true" />
          </button>
        )}
        <button
          type="button"
          draggable
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onKeyDown={(e) => {
            // The handle is focusable, so it has to work from the keyboard too.
            // Alt+Arrow is the conventional pairing and does not collide with
            // the caret-moving arrows.
            if (!e.altKey) return;
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              onMoveUp();
            }
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              onMoveDown();
            }
          }}
          aria-label={`Reorder ${reorderLabel} block`}
          aria-describedby="block-reorder-help"
          title="Drag to reorder, or Alt+Arrow Up/Down"
          className="cursor-grab rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-muted hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary active:cursor-grabbing"
        >
          <GripVertical size={14} aria-hidden="true" />
        </button>
      </div>

      {/* Same hover-capable gate and focus-within escape as the left cluster. */}
      <div className="absolute -right-1 top-1 flex items-center gap-0.5 transition-opacity focus-within:opacity-100 hover-capable:opacity-0 hover-capable:group-hover:opacity-100">
        <button
          type="button"
          onClick={onMoveUp}
          disabled={isFirst}
          aria-label="Move block up"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-muted hover:text-primary dark:hover:text-primary-on-dark disabled:opacity-30 focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ChevronUp size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onMoveDown}
          disabled={isLast}
          aria-label="Move block down"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-muted hover:text-primary dark:hover:text-primary-on-dark disabled:opacity-30 focus-visible:ring-2 focus-visible:ring-primary"
        >
          <ChevronDown size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={onDuplicate}
          aria-label="Duplicate block"
          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface-muted hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Copy size={14} aria-hidden="true" />
        </button>
        <ConfirmAction
          label="Delete block"
          message={`Delete ${block.type === 'row' ? 'Row' : block.type === 'unsupported' ? 'Block' : (definitionFor(block.type)?.label || 'Block')}?`}
          confirmLabel="Delete"
          cancelLabel="Cancel"
          danger
          idleClassName="rounded-md p-1 text-muted-foreground transition-colors hover:bg-rose-50 hover:text-accent-red focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          onConfirm={onDelete}
        >
          <Trash2 size={14} aria-hidden="true" />
        </ConfirmAction>
      </div>
    </>
  );
}
