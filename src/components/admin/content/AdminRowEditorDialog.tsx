'use client';

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/Dialog';
import { BlockContentStudio } from '@/components/visual-edit/composer/BlockContentStudio';
import type { Block, RowBlock } from '@/lib/blocks';
import { rowLeafEditIntent } from './row-edit-intent';

/**
 * The admin document editor's row editor.
 *
 * The dialog is only the frame and the undo-intent adapter. The controls, the
 * seven row transforms and the nested leaf editors are the same
 * `BlockContentStudio` the visual composer uses, so the two surfaces cannot
 * diverge.
 *
 * It uses the shared Radix dialog rather than the local `ModalDialog`: a
 * bulletin's block editor lives inside another Radix dialog, and a plain
 * `position: fixed` child is clipped to that dialog's transformed panel. The
 * portal escapes the panel and stacks its focus trap, Escape handler and
 * backdrop above the bulletin editor.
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
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        data-testid="admin-row-editor"
        hideClose
        overlayClassName="admin-row-editor-overlay z-[10020] bg-slate-950/80 backdrop-blur-md"
        className="z-[10021] flex max-h-[85vh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 overflow-y-auto rounded-3xl border border-white/20 bg-slate-950/95 p-4 text-white shadow-2xl"
      >
        <div className="mb-3 flex items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div>
            <DialogTitle className="text-sm font-bold text-white">Edit row</DialogTitle>
            <DialogDescription className="sr-only">
              Edit the row&apos;s columns and nested blocks.
            </DialogDescription>
          </div>
          <DialogClose asChild>
            <button
              type="button"
              className="rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10 focus-visible:ring-1 focus-visible:ring-accent-gold"
            >
              Done
            </button>
          </DialogClose>
        </div>
        <BlockContentStudio
          currentBlock={row}
          setCurrentBlock={(next, intent) => {
            // A row editor can only produce its own row. Refuse anything else
            // before it reaches the document's top-level write.
            if (next.type !== 'row' || next.id !== row.id) return;
            // Rich editors pass their own intent: `undefined` is typing and
            // `null` is a discrete command (emoji, format, link). Structural
            // row operations already pass `null`; only typing falls back to
            // the leaf-diff key.
            onUpdate(next, intent !== undefined ? intent : rowLeafEditIntent(row, next));
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
