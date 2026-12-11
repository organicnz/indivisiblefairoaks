'use client';

import type { ComponentType, ReactNode } from 'react';
import { ButtonBlockEditor as InlineButtonBlockEditor } from '@/components/admin/content/blocks/ButtonBlockEditor';
import { CodeBlockEditor as InlineCodeBlockEditor } from '@/components/admin/content/blocks/CodeBlockEditor';
import { DividerBlockEditor as InlineDividerBlockEditor } from '@/components/admin/content/blocks/DividerBlockEditor';
import type { InlineBlockEditorProps } from '@/components/admin/content/blocks/editor-props';
import { ImageBlockEditor as InlineImageBlockEditor } from '@/components/admin/content/blocks/ImageBlockEditor';
import { ListBlockEditor as InlineListBlockEditor } from '@/components/admin/content/blocks/ListBlockEditor';
import { TableBlockEditor as InlineTableBlockEditor } from '@/components/admin/content/blocks/TableBlockEditor';
import { TextBlockEditor } from '@/components/admin/content/blocks/TextBlockEditor';
import { UnsupportedBlockEditor as InlineUnsupportedBlockEditor } from '@/components/admin/content/blocks/UnsupportedBlockEditor';
import { ButtonBlockEditor } from '@/components/visual-edit/composer/content/ButtonBlockEditor';
import { CalloutBlockEditor } from '@/components/visual-edit/composer/content/CalloutBlockEditor';
import { CodeBlockEditor } from '@/components/visual-edit/composer/content/CodeBlockEditor';
import { DividerBlockEditor } from '@/components/visual-edit/composer/content/DividerBlockEditor';
import { HeadingBlockEditor } from '@/components/visual-edit/composer/content/HeadingBlockEditor';
import { ImageBlockEditor } from '@/components/visual-edit/composer/content/ImageBlockEditor';
import { ListBlockEditor } from '@/components/visual-edit/composer/content/ListBlockEditor';
import type { LeafInspectorModuleProps } from '@/components/visual-edit/composer/content/leaf-module-props';
import { ParagraphBlockEditor } from '@/components/visual-edit/composer/content/ParagraphBlockEditor';
import { QuoteBlockEditor } from '@/components/visual-edit/composer/content/QuoteBlockEditor';
import { TableBlockEditor } from '@/components/visual-edit/composer/content/TableBlockEditor';
import { UnsupportedBlockEditor } from '@/components/visual-edit/composer/content/UnsupportedBlockEditor';
import { type BlockDefinition, blockDefinitionView, type ContentBlock } from '@/lib/blocks';
import { type BlockModuleRegistry, blockModuleRegistry } from './block-module-registry';
import {
  BulletListPreview,
  ButtonPreview,
  CalloutPreview,
  CodePreview,
  DividerPreview,
  HeadingPreview,
  ImagePreview,
  OrderedListPreview,
  ParagraphPreview,
  QuotePreview,
  TablePreview,
  UnsupportedPreview,
} from './block-previews';

type LeafModule = (props: LeafInspectorModuleProps) => ReactNode;

/** The same block type, previewed and edited by every surface. */
export interface BlockModule {
  /** Schema, validation, renderer, factory and text: the one definition. */
  definition: BlockDefinition;
  /** The miniature renderer shared by the composer and its section list. */
  preview: ComponentType<{ block: ContentBlock }>;
  /** The inline editor used by pages, posts and bulletins. */
  inlineEditor: ComponentType<InlineBlockEditorProps>;
  /** The visual composer's inspector for the same block. */
  inspectorEditor: ComponentType<LeafInspectorModuleProps>;
}

/**
 * The one module registry for every leaf block.
 *
 * The block's schema, validation and saved renderer live in
 * `lib/blocks/definitions.ts`. This registry attaches the three UI
 * presentations to that same definition: the inline editor used by the three
 * authoring surfaces, the visual composer's inspector and its miniature
 * preview. A new block type is one definition plus one entry here; a missing
 * either is a type error.
 */
export const BLOCK_MODULES: BlockModuleRegistry<BlockModule> = blockModuleRegistry({
  paragraph: {
    definition: blockDefinitionView('paragraph'),
    preview: ParagraphPreview,
    inlineEditor: TextBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, paragraphTextId }) =>
      currentBlock.type === 'paragraph' ? (
        <ParagraphBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          paragraphTextId={paragraphTextId}
        />
      ) : null,
  },
  heading: {
    definition: blockDefinitionView('heading'),
    preview: HeadingPreview,
    inlineEditor: TextBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, headingTextId }) =>
      currentBlock.type === 'heading' ? (
        <HeadingBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          headingTextId={headingTextId}
        />
      ) : null,
  },
  bulletList: {
    definition: blockDefinitionView('bulletList'),
    preview: BulletListPreview,
    inlineEditor: InlineListBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, listItemsId }) =>
      currentBlock.type === 'bulletList' || currentBlock.type === 'orderedList' ? (
        <ListBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          listItemsId={listItemsId}
        />
      ) : null,
  },
  orderedList: {
    definition: blockDefinitionView('orderedList'),
    preview: OrderedListPreview,
    inlineEditor: InlineListBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, listItemsId }) =>
      currentBlock.type === 'bulletList' || currentBlock.type === 'orderedList' ? (
        <ListBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          listItemsId={listItemsId}
        />
      ) : null,
  },
  quote: {
    definition: blockDefinitionView('quote'),
    preview: QuotePreview,
    inlineEditor: TextBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, quoteTextId }) =>
      currentBlock.type === 'quote' ? (
        <QuoteBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          quoteTextId={quoteTextId}
        />
      ) : null,
  },
  callout: {
    definition: blockDefinitionView('callout'),
    preview: CalloutPreview,
    inlineEditor: TextBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, calloutTextId }) =>
      currentBlock.type === 'callout' ? (
        <CalloutBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          calloutTextId={calloutTextId}
        />
      ) : null,
  },
  button: {
    definition: blockDefinitionView('button'),
    preview: ButtonPreview,
    inlineEditor: InlineButtonBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, buttonLabelId, buttonHrefId }) =>
      currentBlock.type === 'button' ? (
        <ButtonBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          buttonLabelId={buttonLabelId}
          buttonHrefId={buttonHrefId}
        />
      ) : null,
  },
  image: {
    definition: blockDefinitionView('image'),
    preview: ImagePreview,
    inlineEditor: InlineImageBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, imageSrcId, imageAltId, imageCaptionId }) =>
      currentBlock.type === 'image' ? (
        <ImageBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          imageSrcId={imageSrcId}
          imageAltId={imageAltId}
          imageCaptionId={imageCaptionId}
        />
      ) : null,
  },
  table: {
    definition: blockDefinitionView('table'),
    preview: TablePreview,
    inlineEditor: InlineTableBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, tableHeadId, tableRowsId }) =>
      currentBlock.type === 'table' ? (
        <TableBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          tableHeadId={tableHeadId}
          tableRowsId={tableRowsId}
        />
      ) : null,
  },
  code: {
    definition: blockDefinitionView('code'),
    preview: CodePreview,
    inlineEditor: InlineCodeBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, codeTextId }) =>
      currentBlock.type === 'code' ? (
        <CodeBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          codeTextId={codeTextId}
        />
      ) : null,
  },
  divider: {
    definition: blockDefinitionView('divider'),
    preview: DividerPreview,
    inlineEditor: InlineDividerBlockEditor,
    inspectorEditor: ({ currentBlock }) =>
      currentBlock.type === 'divider' ? <DividerBlockEditor /> : null,
  },
  unsupported: {
    definition: blockDefinitionView('unsupported'),
    preview: UnsupportedPreview,
    inlineEditor: InlineUnsupportedBlockEditor,
    inspectorEditor: ({ currentBlock, setCurrentBlock, unsupportedHtmlId }) =>
      currentBlock.type === 'unsupported' ? (
        <UnsupportedBlockEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          unsupportedHtmlId={unsupportedHtmlId}
        />
      ) : null,
  },
});

export type { LeafModule };
