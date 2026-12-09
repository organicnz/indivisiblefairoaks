'use client';

import { toast } from 'sonner';
import { moveBlockItem } from '@/lib/block-order';
import { cloneBlockWithFreshIds, convertBlock } from '@/lib/blocks';
import { moveTargetForSection, sectionLabelForBlock } from '@/lib/visual-sections';
import type { SectionMutationScope } from './section-mutation-scope';

export function useVisualEditSectionDeletion(scope: SectionMutationScope) {
  const deleteSections = async (indexes: number[]) => {
    if (indexes.length === 0 || scope.refuseDocumentMutation()) return;
    scope.applyComposerDraft();
    const priorBlocks = [...scope.blocksRef.current];
    const priorSelected = new Set(scope.selectedBlockIds);
    const priorActive = scope.activeBlockIndex;
    const deletedIds = new Set<string>();
    const nextBlocks = [...scope.blocksRef.current];
    for (const index of [...indexes].sort((a, b) => b - a)) {
      if (index >= 0 && index < nextBlocks.length) {
        const [removed] = nextBlocks.splice(index, 1);
        if (removed?.id) deletedIds.add(removed.id);
      }
    }
    scope.setSelectedBlockIds((previous) => {
      const next = new Set(previous);
      for (const id of deletedIds) next.delete(id);
      return next;
    });
    const rollbackComposer = scope.composer.reconcileAfterDelete(indexes, nextBlocks);
    if (priorActive !== null && indexes.includes(priorActive)) {
      scope.setActiveBlockIndex(
        nextBlocks.length > 0 ? Math.max(0, Math.min(priorActive, nextBlocks.length - 1)) : null
      );
    }
    scope.commitBlocks(nextBlocks, indexes.length > 1 ? 'batch-delete' : null);
    const result = await scope.persistBlocks(
      nextBlocks,
      indexes.length === 1 ? 'Section deleted' : `${indexes.length} sections deleted`,
      { action: { label: 'Undo', onClick: scope.undo } }
    );
    if (!result.success) {
      scope.commitBlocks(priorBlocks);
      scope.setSelectedBlockIds(priorSelected);
      scope.setActiveBlockIndex(priorActive);
      rollbackComposer();
      toast.error('Deletion rolled back: changes could not be saved to backend.');
    }
  };
  return { deleteSections, deleteSection: (index: number) => deleteSections([index]) };
}

export function useVisualEditSectionMove(scope: SectionMutationScope) {
  return async (blockIndex: number, direction: 'up' | 'down') => {
    if (scope.refuseDocumentMutation()) return;
    const targetIndex = moveTargetForSection(scope.sections, blockIndex, direction);
    if (targetIndex === null) return;
    scope.applyComposerDraft();
    const priorBlocks = [...scope.blocksRef.current];
    const priorActive = scope.activeBlockIndex;
    const nextBlocks = [...scope.blocksRef.current];
    const temp = nextBlocks[blockIndex];
    nextBlocks[blockIndex] = nextBlocks[targetIndex];
    nextBlocks[targetIndex] = temp;
    scope.commitBlocks(nextBlocks, `move:${blockIndex}`);
    scope.setActiveBlockIndex(targetIndex);
    const result = await scope.persistBlocks(nextBlocks, 'Section order updated', {
      action: { label: 'Undo', onClick: scope.undo },
    });
    if (!result.success) {
      scope.commitBlocks(priorBlocks);
      scope.setActiveBlockIndex(priorActive);
      toast.error('Section move rolled back: could not sync with backend.');
    }
  };
}

export function useVisualEditBlockReorder(scope: SectionMutationScope) {
  const moveBlockTo = async (from: number, to: number) => {
    if (from === to || scope.refuseDocumentMutation()) return;
    const total = scope.blocksRef.current.length;
    if (from < 0 || to < 0 || from >= total || to >= total) return;
    scope.applyComposerDraft();
    const priorBlocks = [...scope.blocksRef.current];
    const priorActive = scope.activeBlockIndex;
    const priorSelected = new Set(scope.selectedBlockIds);
    const next = moveBlockItem(scope.blocksRef.current, { from, to });
    scope.commitBlocks(next, `reorder:${from}`);
    scope.setActiveBlockIndex(to);
    const moved = next[to];
    if (moved) scope.setSelectedBlockIds(new Set([moved.id]));
    const result = await scope.persistBlocks(next, 'Block order updated', {
      action: { label: 'Undo', onClick: scope.undo },
    });
    if (!result.success) {
      scope.commitBlocks(priorBlocks);
      scope.setActiveBlockIndex(priorActive);
      scope.setSelectedBlockIds(priorSelected);
      toast.error('Block reorder rolled back: could not sync with backend.');
    }
  };
  const reorderWithConfirmation = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || scope.refuseDocumentMutation()) return;
    const block = scope.blocksRef.current[fromIndex];
    scope.setReorderConfirm({
      fromIndex,
      toIndex,
      label: block ? sectionLabelForBlock(block) : `Block #${fromIndex + 1}`,
    });
  };
  return { moveBlockTo, reorderWithConfirmation };
}

export function useVisualEditSectionTransforms(scope: SectionMutationScope) {
  const duplicate = async (blockIndex: number) => {
    if (scope.refuseDocumentMutation()) return;
    const source = scope.blocksRef.current[blockIndex];
    if (!source) return;
    const priorBlocks = [...scope.blocksRef.current];
    const duplicated = cloneBlockWithFreshIds(source);
    const nextBlocks = [...scope.blocksRef.current];
    nextBlocks.splice(blockIndex + 1, 0, duplicated);
    scope.commitBlocks(nextBlocks, null);
    scope.setActiveBlockIndex(blockIndex + 1);
    const result = await scope.persistBlocks(nextBlocks, 'Section duplicated in Supabase');
    if (!result.success) {
      scope.commitBlocks(priorBlocks);
      scope.setActiveBlockIndex(blockIndex);
      toast.error('Duplicate rolled back: could not sync with backend.');
    }
  };
  const convert = async (
    blockIndex: number,
    targetType: Parameters<typeof convertBlock>[1],
    options?: Parameters<typeof convertBlock>[2]
  ) => {
    if (scope.refuseDocumentMutation()) return;
    const source = scope.blocksRef.current[blockIndex];
    if (!source || source.type === 'row') return;
    const converted = convertBlock(source, targetType, options);
    if (converted === source) return;
    const priorBlocks = [...scope.blocksRef.current];
    const nextBlocks = [...scope.blocksRef.current];
    nextBlocks[blockIndex] = converted;
    scope.commitBlocks(nextBlocks, null);
    const result = await scope.persistBlocks(nextBlocks, `Section converted to ${targetType}`);
    if (!result.success) {
      scope.commitBlocks(priorBlocks);
      toast.error('Convert rolled back: could not sync with backend.');
    }
  };
  return { duplicate, convert };
}
