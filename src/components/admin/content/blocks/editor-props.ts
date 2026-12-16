import type { ClipboardEvent, FormEvent, KeyboardEvent } from 'react';
import type { EditorInlineRegionHandle, LinkEntryController } from '@/components/editor';
import type { Block, CalloutTone, InsertableBlockType } from '@/lib/blocks';
import type { BlockLinkContext } from '../useBlockLinkEditor';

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
  /** `itemIndex` is set by list items, whose DOM is one editable per `<li>`. */
  onInput: (event: FormEvent<HTMLElement>, block: Block, itemIndex?: number) => void;
  onKeyDown: (
    event: KeyboardEvent<HTMLElement>,
    block: Block,
    index: number,
    itemIndex?: number
  ) => void;
  /**
   * The clipboard path. The editor owns block splitting and inline flattening;
   * a module only hands it the element the paste landed in.
   */
  onPaste: (
    event: ClipboardEvent<HTMLElement>,
    block: Block,
    index: number,
    itemIndex?: number
  ) => void;
  /** Third argument is the undo intent; see BlockEditor's `onChange` contract. */
  onUpdate: (id: string, patch: Partial<Block>, intent?: string | null) => void;
  /** Expose this block's inline region to the block-level link dialog. */
  registerRegion: (region: EditorInlineRegionHandle | null) => void;
  onOpenLinkEditor: () => void;
  onRemoveLink: () => void;
  /** The shared link controller while this block's dialog is open. */
  linkEntry?: LinkEntryController<BlockLinkContext> | null;
  linkNotice?: string | null;
  onDismissLinkNotice?: () => void;
  onPickBlock: (kind: InsertableBlockType, tone: CalloutTone) => void;
}
