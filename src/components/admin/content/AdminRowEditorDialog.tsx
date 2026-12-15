'use client';

import { BlockContentStudio } from '@/components/visual-edit/composer/BlockContentStudio';
import { ModalDialog } from '@/components/visual-edit/ModalDialog';
import type { Block, RowBlock } from '@/lib/blocks';
import { rowLeafEditIntent } from './row-edit-intent';

/**
 * The admin document editor's row editor.
 *
 * The dialog is only the frame and the undo-intent adapter. The controls, the
 * seven row transforms and the nested leaf editors are the same
 * `BlockContentStudio` the visual composer uses, so the two surfaces cannot
 * diverge.
 */
export function AdminRowEditorDialog({
  row,
  onUpdate,
  onClose,
}: {
  row: RowBlock;
  onUpdate: (next: Block, intent: string | null) => void;
  onClose: () => void;
}) {
  return (
    <ModalDialog
      testId="admin-row-editor"
      ariaLabel="Edit row"
      onDismiss={onClose}
      backdropClassName="fixed inset-0 z-[10020] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md"
      panelClassName="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-y-auto rounded-3xl border border-white/20 bg-slate-950/95 p-4 text-white shadow-2xl"
    >
      <div className="mb-3 flex items-center justify-between gap-3 border-b border-white/10 pb-3">
        <h2 className="text-sm font-bold text-white">Edit row</h2>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 focus-visible:ring-1 focus-visible:ring-accent-gold"
        >
          Done
        </button>
      </div>
      <BlockContentStudio
        currentBlock={row}
        setCurrentBlock={(next) => {
          // A row editor can only produce its own row. Refuse anything else
          // before it reaches the document's top-level write.
          if (next.type !== 'row' || next.id !== row.id) return;
          onUpdate(next, rowLeafEditIntent(row, next));
        }}
      />
    </ModalDialog>
  );
}
