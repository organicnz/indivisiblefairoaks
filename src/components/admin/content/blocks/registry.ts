import type { ComponentType } from 'react';
import {
  type BlockModuleRegistry,
  blockModuleRegistry,
} from '@/components/editor/blocks/block-module-registry';
import { ButtonBlockEditor } from './ButtonBlockEditor';
import { CodeBlockEditor } from './CodeBlockEditor';
import { DividerBlockEditor } from './DividerBlockEditor';
import type { InlineBlockEditorProps } from './editor-props';
import { ImageBlockEditor } from './ImageBlockEditor';
import { ListBlockEditor } from './ListBlockEditor';
import { TableBlockEditor } from './TableBlockEditor';
import { TextBlockEditor } from './TextBlockEditor';
import { UnsupportedBlockEditor } from './UnsupportedBlockEditor';

export type InlineBlockModule = ComponentType<InlineBlockEditorProps>;

/**
 * The admin inline editor's block modules.
 *
 * This is the one registry pages, posts and bulletins share. A block type is
 * added here once and appears on all three surfaces; the exhaustive record
 * means a new `LeafBlockType` cannot ship without an editor.
 */
export const INLINE_BLOCK_MODULES: BlockModuleRegistry<InlineBlockModule> = blockModuleRegistry({
  paragraph: TextBlockEditor,
  heading: TextBlockEditor,
  bulletList: ListBlockEditor,
  orderedList: ListBlockEditor,
  quote: TextBlockEditor,
  callout: TextBlockEditor,
  code: CodeBlockEditor,
  image: ImageBlockEditor,
  divider: DividerBlockEditor,
  table: TableBlockEditor,
  button: ButtonBlockEditor,
  unsupported: UnsupportedBlockEditor,
});

export type { InlineBlockEditorProps } from './editor-props';
