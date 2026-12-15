'use client';

import { BlockLibraryPanel } from './BlockLibraryPanel';
import type { BlockTemplate } from './block-library-templates';
import { ModalDialog } from './ModalDialog';

interface BlockLibraryModalProps {
  open: boolean;
  onClose: () => void;
  onInsertBlock: (template: BlockTemplate, targetIndex?: number) => void;
  insertTargetIndex?: number | null;
}

export function BlockLibraryModal({
  open,
  onClose,
  onInsertBlock,
  insertTargetIndex,
}: BlockLibraryModalProps) {
  if (!open) return null;

  return (
    <ModalDialog
      testId="block-library-dialog"
      ariaLabel="Visual Composer Element Library"
      onDismiss={onClose}
      backdropClassName="fixed inset-0 z-[10020] flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in-0 pointer-events-auto"
      panelClassName="flex flex-col w-full max-w-3xl max-h-[85vh] rounded-3xl border border-white/20 bg-slate-950/95 text-white shadow-2xl overflow-hidden overscroll-contain"
    >
      <BlockLibraryPanel
        onInsertBlock={onInsertBlock}
        insertTargetIndex={insertTargetIndex}
        onClose={onClose}
        embedded={false}
      />
    </ModalDialog>
  );
}
