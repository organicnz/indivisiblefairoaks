'use client';

import { toast } from 'sonner';
import { type Block, createContentBlock, nextBlockId } from '@/lib/blocks';
import type { LinkOverrideOptions } from '@/lib/content-links';
import {
  type BlockTemplate,
  materializeTemplate,
  rowStarterTemplate,
} from './block-library-templates';
import { visualEditSessionBlocker } from './visual-edit-session-guard';
import type { InlineEditSession } from './visual-edit-types';

export interface VisualEditBlockAuthoringScope {
  blocksRef: { current: Block[] };
  inlineSessionRef: { current: InlineEditSession | null };
  imageEditOpen: () => boolean;
  refuseDocumentMutation: () => boolean;
  describeUnsaveableDocument: () => string | null;
  commitBlocks: (blocks: Block[], coalesceKey?: string | null) => void;
  setBlocks: (blocks: Block[]) => void;
  openVisualComposer: (mode: 'block', blockIndex: number) => void;
}

export function useVisualEditBlockAuthoring(scope: VisualEditBlockAuthoringScope) {
  const openEditSection = (blockIndex: number) => scope.openVisualComposer('block', blockIndex);

  const addSection = (type: Block['type'], insertAfterBlockIndex?: number) => {
    if (scope.refuseDocumentMutation()) return;
    const block: Block =
      type === 'row'
        ? materializeTemplate(rowStarterTemplate(2))
        : createContentBlock(type === 'unsupported' ? 'paragraph' : type, { id: nextBlockId() });
    const next = [...scope.blocksRef.current];
    let index: number;
    if (
      insertAfterBlockIndex !== undefined &&
      insertAfterBlockIndex >= 0 &&
      insertAfterBlockIndex < next.length
    ) {
      next.splice(insertAfterBlockIndex + 1, 0, block);
      index = insertAfterBlockIndex + 1;
    } else {
      next.push(block);
      index = next.length - 1;
    }
    scope.commitBlocks(next);
    scope.openVisualComposer('block', index);
  };

  const insertFromLibrary = (template: BlockTemplate, targetIndex?: number) => {
    if (scope.refuseDocumentMutation()) return;
    const block = materializeTemplate(template);
    const next = [...scope.blocksRef.current];
    let index = next.length;
    if (typeof targetIndex === 'number' && targetIndex >= 0 && targetIndex <= next.length) {
      next.splice(targetIndex, 0, block);
      index = targetIndex;
    } else {
      next.push(block);
    }
    scope.setBlocks(next);
    scope.commitBlocks(next, `insert-library:${template.id}`);
    toast.success(`Inserted ${template.title} into layout`);
    scope.openVisualComposer('block', index);
  };

  return { openEditSection, addSection, insertFromLibrary };
}

export interface VisualEditDocumentSaveScope {
  blocksRef: { current: Block[] };
  inlineSessionRef: { current: InlineEditSession | null };
  imageEditOpen: () => boolean;
  describeUnsaveableDocument: () => string | null;
  commitInlineEdit: (session: InlineEditSession) => Promise<void> | void;
  persistBlocks: (
    blocks: Block[],
    message: string,
    toastOptions?: { action?: { label: string; onClick: () => void } },
    statusOverride?: 'publish' | 'draft',
    options?: LinkOverrideOptions
  ) => Promise<{ success: boolean }>;
}

/** The save every entry point uses; an open inline edit owns the write. */
export function useVisualEditDocumentSave(scope: VisualEditDocumentSaveScope) {
  return async (successMessage: string, options?: LinkOverrideOptions) => {
    const inline = scope.inlineSessionRef.current;
    if (inline) {
      await scope.commitInlineEdit(inline);
      return;
    }
    const refusal = scope.describeUnsaveableDocument();
    if (refusal) {
      toast.error(refusal);
      return;
    }
    const blocked = visualEditSessionBlocker(
      { imageEditOpen: scope.imageEditOpen() },
      'saving the page'
    );
    if (blocked) {
      toast.info(blocked);
      return;
    }
    await scope.persistBlocks(
      scope.blocksRef.current,
      successMessage,
      undefined,
      undefined,
      options
    );
  };
}
