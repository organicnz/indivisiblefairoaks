import type { Block } from '@/lib/blocks';
import type { VisualSection } from '@/lib/visual-sections';
import type { VisualEditComposerApi } from './useVisualEditComposer';

export interface SectionMutationScope {
  blocksRef: { current: Block[] };
  sections: VisualSection[];
  selectedBlockIds: Set<string>;
  activeBlockIndex: number | null;
  composer: Pick<VisualEditComposerApi, 'reconcileAfterDelete'>;
  applyComposerDraft: () => void;
  commitBlocks: (blocks: Block[], coalesceKey?: string | null) => void;
  persistBlocks: (
    blocks: Block[],
    message?: string,
    toastOptions?: { action?: { label: string; onClick: () => void } }
  ) => Promise<{ success: boolean }>;
  undo: () => void;
  refuseDocumentMutation: () => boolean;
  setSelectedBlockIds: (ids: Set<string> | ((previous: Set<string>) => Set<string>)) => void;
  setActiveBlockIndex: (index: number | null) => void;
  setReorderConfirm: (value: { fromIndex: number; toIndex: number; label: string } | null) => void;
}
