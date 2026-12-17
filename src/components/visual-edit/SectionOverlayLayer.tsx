'use client';

import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Block, CalloutTone, HeadingLevel, LeafBlockType } from '@/lib/blocks';
import type { VisualSection } from '@/lib/visual-sections';
import type { VisualSectionOverlayItem } from '@/types/unified';
import { SectionOverlayItem } from './SectionOverlayItem';

export function SectionOverlayLayer({
  items,
  blocks,
  sections,
  selectedBlockIndexes,
  activeBlockIndex,
  showAllSectionBorders,
  isVisualComposerOpen,
  hasCopiedStyles,
  savingBackend,
  onAddAfter,
  onBeginDrag,
  onMoveVisible,
  onSelect,
  onEdit,
  onReplaceImage,
  onOpenComposer,
  onCopyStyles,
  onPasteStyles,
  onDuplicate,
  onMove,
  onConvert,
  onToggleFrame,
  onDelete,
}: {
  items: VisualSectionOverlayItem[];
  blocks: Block[];
  sections: VisualSection[];
  selectedBlockIndexes: ReadonlySet<number>;
  activeBlockIndex: number | null;
  showAllSectionBorders: boolean;
  isVisualComposerOpen: boolean;
  hasCopiedStyles: boolean;
  savingBackend: boolean;
  onAddAfter: (blockIndex: number) => void;
  onBeginDrag: (event: ReactPointerEvent<HTMLButtonElement>, blockIndex: number) => void;
  onMoveVisible: (blockIndex: number, direction: 'up' | 'down') => void;
  onSelect: (blockIndex: number, additive: boolean) => void;
  onEdit: (blockIndex: number) => void;
  onReplaceImage: (blockIndex: number) => void;
  onOpenComposer: (mode: 'block' | 'section', blockIndex: number) => void;
  onCopyStyles: (blockIndex: number, label: string) => void;
  onPasteStyles: (blockIndex: number, label: string) => void;
  onDuplicate: (blockIndex: number) => void;
  onMove: (blockIndex: number, direction: 'up' | 'down') => void;
  onConvert: (
    blockIndex: number,
    targetType: LeafBlockType,
    options?: { headingLevel?: HeadingLevel; calloutTone?: CalloutTone }
  ) => void;
  onToggleFrame: (blockIndex: number) => void;
  onDelete: (blockIndex: number) => void;
}) {
  return (
    <div aria-hidden="false" className="fixed inset-0 pointer-events-none z-40 overflow-hidden">
      {items.map((item) => (
        <SectionOverlayItem
          key={item.domIndex}
          item={item}
          blocks={blocks}
          sections={sections}
          selectedBlockIndexes={selectedBlockIndexes}
          activeBlockIndex={activeBlockIndex}
          showAllSectionBorders={showAllSectionBorders}
          isVisualComposerOpen={isVisualComposerOpen}
          hasCopiedStyles={hasCopiedStyles}
          savingBackend={savingBackend}
          onAddAfter={onAddAfter}
          onBeginDrag={onBeginDrag}
          onMoveVisible={onMoveVisible}
          onSelect={onSelect}
          onEdit={onEdit}
          onReplaceImage={onReplaceImage}
          onOpenComposer={onOpenComposer}
          onCopyStyles={onCopyStyles}
          onPasteStyles={onPasteStyles}
          onDuplicate={onDuplicate}
          onMove={onMove}
          onConvert={onConvert}
          onToggleFrame={onToggleFrame}
          onDelete={onDelete}
        />
      ))}
    </div>
  );
}
