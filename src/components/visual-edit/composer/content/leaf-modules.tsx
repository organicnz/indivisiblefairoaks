'use client';

import type { ReactNode } from 'react';
import {
  type BlockModuleRegistry,
  blockModuleRegistry,
} from '@/components/editor/blocks/block-module-registry';
import { ButtonBlockEditor } from './ButtonBlockEditor';
import { CalloutBlockEditor } from './CalloutBlockEditor';
import { CodeBlockEditor } from './CodeBlockEditor';
import { DividerBlockEditor } from './DividerBlockEditor';
import { HeadingBlockEditor } from './HeadingBlockEditor';
import { ImageBlockEditor } from './ImageBlockEditor';
import { ListBlockEditor } from './ListBlockEditor';
import type { LeafInspectorModuleProps } from './leaf-module-props';
import { ParagraphBlockEditor } from './ParagraphBlockEditor';
import { QuoteBlockEditor } from './QuoteBlockEditor';
import { TableBlockEditor } from './TableBlockEditor';
import { UnsupportedBlockEditor } from './UnsupportedBlockEditor';

type LeafModule = (props: LeafInspectorModuleProps) => ReactNode;

/**
 * The visual composer's block modules.
 *
 * Every module is individually registered by type, and the exhaustive record
 * makes a missing editor a compile error. `LeafContentStudio` therefore only
 * selects a module; it no longer knows which type needs which fields.
 */
export const LEAF_INSPECTOR_MODULES: BlockModuleRegistry<LeafModule> = blockModuleRegistry({
  heading: ({ currentBlock, setCurrentBlock, headingTextId }) =>
    currentBlock.type === 'heading' ? (
      <HeadingBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        headingTextId={headingTextId}
      />
    ) : null,
  paragraph: ({ currentBlock, setCurrentBlock, paragraphTextId }) =>
    currentBlock.type === 'paragraph' ? (
      <ParagraphBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        paragraphTextId={paragraphTextId}
      />
    ) : null,
  image: ({ currentBlock, setCurrentBlock, imageSrcId, imageAltId, imageCaptionId }) =>
    currentBlock.type === 'image' ? (
      <ImageBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        imageSrcId={imageSrcId}
        imageAltId={imageAltId}
        imageCaptionId={imageCaptionId}
      />
    ) : null,
  button: ({ currentBlock, setCurrentBlock, buttonLabelId, buttonHrefId }) =>
    currentBlock.type === 'button' ? (
      <ButtonBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        buttonLabelId={buttonLabelId}
        buttonHrefId={buttonHrefId}
      />
    ) : null,
  callout: ({ currentBlock, setCurrentBlock, calloutTextId }) =>
    currentBlock.type === 'callout' ? (
      <CalloutBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        calloutTextId={calloutTextId}
      />
    ) : null,
  quote: ({ currentBlock, setCurrentBlock, quoteTextId }) =>
    currentBlock.type === 'quote' ? (
      <QuoteBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        quoteTextId={quoteTextId}
      />
    ) : null,
  bulletList: ({ currentBlock, setCurrentBlock, listItemsId }) =>
    currentBlock.type === 'bulletList' || currentBlock.type === 'orderedList' ? (
      <ListBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        listItemsId={listItemsId}
      />
    ) : null,
  orderedList: ({ currentBlock, setCurrentBlock, listItemsId }) =>
    currentBlock.type === 'bulletList' || currentBlock.type === 'orderedList' ? (
      <ListBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        listItemsId={listItemsId}
      />
    ) : null,
  code: ({ currentBlock, setCurrentBlock, codeTextId }) =>
    currentBlock.type === 'code' ? (
      <CodeBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        codeTextId={codeTextId}
      />
    ) : null,
  table: ({ currentBlock, setCurrentBlock, tableHeadId, tableRowsId }) =>
    currentBlock.type === 'table' ? (
      <TableBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        tableHeadId={tableHeadId}
        tableRowsId={tableRowsId}
      />
    ) : null,
  divider: ({ currentBlock }) => (currentBlock.type === 'divider' ? <DividerBlockEditor /> : null),
  unsupported: ({ currentBlock, setCurrentBlock, unsupportedHtmlId }) =>
    currentBlock.type === 'unsupported' ? (
      <UnsupportedBlockEditor
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        unsupportedHtmlId={unsupportedHtmlId}
      />
    ) : null,
});
