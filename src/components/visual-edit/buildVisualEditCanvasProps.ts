import type { ComponentProps } from 'react';
import { toast } from 'sonner';
import type { BatchSelectionBar } from './BatchSelectionBar';
import type { RecoveredDraftBanner } from './RecoveredDraftBanner';
import type { SectionOverlayLayer } from './SectionOverlayLayer';
import type { SlashCommandMenu } from './SlashCommandMenu';
import {
  compileClassNames,
  getStylesClipboard,
  readComposerStylesFromBlock,
  setStylesClipboard,
} from './VisualComposerInspector';
import type { VisualEditComposerScope } from './visual-edit-composer-scope';
import { wrapSelectionInBlock } from './visual-edit-overlay-helpers';

type BannerProps = ComponentProps<typeof RecoveredDraftBanner>;
type SectionProps = ComponentProps<typeof SectionOverlayLayer>;
type BatchProps = ComponentProps<typeof BatchSelectionBar>;
type SlashProps = ComponentProps<typeof SlashCommandMenu>;

export interface VisualEditCanvasProps {
  banner: BannerProps;
  sectionOverlay: SectionProps | null;
  batchBar: BatchProps | null;
  slashMenu: SlashProps | null;
}

type CanvasScope = Pick<
  VisualEditComposerScope,
  'document' | 'sections' | 'selection' | 'inline' | 'link' | 'composer' | 'chrome' | 'actions'
>;

export function buildVisualEditCanvasProps(scope: CanvasScope): VisualEditCanvasProps {
  const { document: doc, sections: sec, selection, inline, link, composer, actions } = scope;

  const banner: BannerProps = {
    visible: Boolean(doc.recoveredDraft) && !doc.dirty,
    blockedReason: doc.recoveredDraftBlockedReason,
    onRestore: doc.restoreRecovered,
    onDiscard: doc.discardRecovered,
  };

  const sectionOverlay: SectionProps | null =
    doc.enabled &&
    sec.showSectionBadges &&
    sec.sectionOverlays.length > 0 &&
    sec.sectionActionsAvailable
      ? {
          items: sec.sectionOverlays,
          blocks: doc.blocks,
          sections: sec.sections,
          selectedBlockIndexes: selection.selectedBlockIndexes,
          activeBlockIndex: selection.activeBlockIndex,
          showAllSectionBorders: sec.showAllSectionBorders,
          isVisualComposerOpen: composer.isOpen,
          hasCopiedStyles: selection.hasCopiedStyles,
          savingBackend: sec.savingBackend,
          onAddAfter: (index) => scope.chrome.openBlockLibrary(index + 1),
          onBeginDrag: sec.beginBlockDrag,
          onMoveVisible: sec.moveBlockToVisibleNeighbour,
          onSelect: (index, additive) => {
            if (additive) selection.toggleBlockSelection(index);
            else selection.selectBlockOnly(index);
          },
          onEdit: (index) => {
            selection.setActiveBlockIndex(index);
            actions.openEditSection(index);
          },
          onReplaceImage: (index) => {
            selection.setActiveBlockIndex(index);
            actions.openEditSection(index);
            actions.openMedia('section');
          },
          onOpenComposer: actions.openComposer,
          onCopyStyles: (index, label) => {
            const block = doc.blocks[index];
            if (!block) return;
            setStylesClipboard(readComposerStylesFromBlock(block));
            selection.setHasCopiedStyles(true);
            toast.success(`Copied styles from ${label}`);
          },
          onPasteStyles: (index, label) => {
            const clipboard = getStylesClipboard();
            const block = doc.blocks[index];
            if (!clipboard || !block) return;
            const compiled = compileClassNames('block', clipboard);
            const saved = composer.api.saveBlock(
              block,
              compiled,
              clipboard.anchorId || undefined,
              clipboard.customStyle || undefined
            );
            if (saved) toast.success(`Pasted styles onto ${label}`);
          },
          onDuplicate: actions.duplicateSection,
          onMove: actions.moveSection,
          onConvert: actions.convertSection,
          onToggleFrame: sec.toggleSectionFrame,
          onDelete: actions.deleteSection,
        }
      : null;

  const batchBar: BatchProps | null =
    selection.selectedBlockIndexes.size > 1 && !composer.isOpen && sec.sectionActionsAvailable
      ? {
          count: selection.selectedBlockIndexes.size,
          saving: sec.savingBackend,
          onStyleTogether: () =>
            actions.openComposer('block', Array.from(selection.selectedBlockIndexes)[0] ?? 0),
          onDeleteSelected: () =>
            actions.deleteSections(Array.from(selection.selectedBlockIndexes)),
          onClear: selection.clearSelection,
        }
      : null;

  const slashMenu: SlashProps | null = inline.session
    ? {
        open: link.isSlashMenuOpen,
        onClose: link.closeSlash,
        position: {
          top: inline.session.top + 42,
          left: Math.max(12, inline.session.left),
        },
        onExecuteCommand: (command) => {
          link.runWithSlashSelection(() => {
            if (
              command === 'h2' ||
              command === 'h3' ||
              command === 'paragraph' ||
              command === 'bulletList' ||
              command === 'orderedList' ||
              command === 'code' ||
              command === 'clear'
            ) {
              inline.region.apply(command);
            } else if (command === 'quote') {
              wrapSelectionInBlock('blockquote', 'border-l-4 border-accent-gold pl-3 italic my-2');
            } else if (command === 'divider') {
              wrapSelectionInBlock('hr', 'my-4 border-t border-border');
            } else if (command === 'callout') {
              wrapSelectionInBlock(
                'aside',
                'my-2 rounded-xl border border-primary/30 bg-primary/10 p-3 text-sm'
              );
            }
          });
        },
        onOpenGhostwriter: link.openGhostwriter,
        onInsertLink: link.insertFromSlash,
      }
    : null;

  return { banner, sectionOverlay, batchBar, slashMenu };
}
