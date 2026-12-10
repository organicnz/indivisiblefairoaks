import type { FormEvent, KeyboardEvent } from 'react';
import type { EditorInlineRegionHandle } from '@/components/editor';
import type { Block, CalloutTone } from '@/lib/blocks';
import type { BlockKind } from '../block-definitions';

/**
 * The one prop bag every inline block module receives.
 *
 * The block editor owns the document, selection and debounce; a module owns
 * only how its block looks and how one field updates. Keeping this interface in
 * one place is what lets `BlockBody` dispatch without knowing any block type.
 */
export interface InlineBlockEditorProps {
  block: Block;
  index: number;
  registerRef: (id: string) => (el: HTMLElement | null) => void;
  onInput: (event: FormEvent<HTMLElement>, block: Block) => void;
  onKeyDown: (
    event: KeyboardEvent<HTMLElement>,
    block: Block,
    index: number,
    itemIndex?: number
  ) => void;
  /** Third argument is the undo intent; see BlockEditor's `onChange` contract. */
  onUpdate: (id: string, patch: Partial<Block>, intent?: string | null) => void;
  /** Expose this block's inline region to the block-level link popover. */
  registerRegion: (region: EditorInlineRegionHandle | null) => void;
  onOpenLinkEditor: () => void;
  onCloseLinkEditor: () => void;
  onApplyLink: (href: string) => string | null;
  onRemoveLink: () => void;
  linkEditorOpen: boolean;
  linkEditorHref: string;
  linkNotice?: string | null;
  onDismissLinkNotice?: () => void;
  onPickBlock: (kind: BlockKind, tone: CalloutTone) => void;
}
