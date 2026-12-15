'use client';

import {
  addRowColumn,
  addRowLeaf,
  type Block,
  type ContentBlock,
  type InsertableBlockType,
  moveRowColumn,
  removeRowColumn,
  removeRowLeaf,
  reorderRowLeaf,
  updateRowLeaf,
} from '@/lib/blocks';
import {
  BlockTypeConverter,
  ButtonBlockEditor,
  CalloutBlockEditor,
  CodeBlockEditor,
  DividerBlockEditor,
  HeadingBlockEditor,
  ImageBlockEditor,
  ListBlockEditor,
  ParagraphBlockEditor,
  QuoteBlockEditor,
  TableBlockEditor,
  UnsupportedBlockEditor,
} from './content';
import { LeafContentStudio } from './content/LeafContentStudio';
import { RowBlockEditor } from './content/RowBlockEditor';

export {
  BlockTypeConverter,
  ButtonBlockEditor,
  CalloutBlockEditor,
  CodeBlockEditor,
  DividerBlockEditor,
  HeadingBlockEditor,
  ImageBlockEditor,
  ListBlockEditor,
  ParagraphBlockEditor,
  QuoteBlockEditor,
  TableBlockEditor,
  UnsupportedBlockEditor,
};

export interface BlockContentStudioProps {
  currentBlock: Block;
  setCurrentBlock: (block: Block) => void;
  headingTextId?: string;
  paragraphTextId?: string;
  imageSrcId?: string;
  imageAltId?: string;
  imageCaptionId?: string;
  buttonLabelId?: string;
  buttonHrefId?: string;
  calloutTextId?: string;
  quoteTextId?: string;
  listItemsId?: string;
  codeTextId?: string;
  tableHeadId?: string;
  tableRowsId?: string;
  unsupportedHtmlId?: string;
}

/**
 * The Content tab for whatever block is selected.
 *
 * A row is a different editor, not a different set of fields: its content is
 * the columns and the blocks inside them, and every one of those operations
 * produces a new `RowBlock` through the same `setCurrentBlock` the leaf editors
 * use. That is what keeps the row on the panel's normal save/undo path — a row
 * that took a side door to the page would be the one block whose edits Escape
 * did not guard.
 */
export function BlockContentStudio({
  currentBlock,
  setCurrentBlock,
  ...leafIds
}: BlockContentStudioProps) {
  if (currentBlock.type !== 'row') {
    return (
      <LeafContentStudio
        currentBlock={currentBlock}
        setCurrentBlock={setCurrentBlock}
        {...leafIds}
      />
    );
  }

  const addColumn = () => {
    const columns = addRowColumn(currentBlock.columns);
    if (columns) setCurrentBlock({ ...currentBlock, columns });
  };

  const removeColumn = (columnIndex: number) => {
    const columns = removeRowColumn(currentBlock.columns, columnIndex);
    if (columns) setCurrentBlock({ ...currentBlock, columns });
  };

  const addBlock = (columnIndex: number, kind: InsertableBlockType) => {
    const columns = addRowLeaf(currentBlock.columns, columnIndex, kind);
    if (columns) setCurrentBlock({ ...currentBlock, columns });
  };

  const reorderBlock = (columnIndex: number, blockId: string, targetIndex: number) => {
    const columns = reorderRowLeaf(currentBlock.columns, columnIndex, blockId, targetIndex);
    if (columns) setCurrentBlock({ ...currentBlock, columns });
  };

  const removeBlock = (blockId: string) => {
    const columns = removeRowLeaf(currentBlock.columns, blockId);
    if (columns) setCurrentBlock({ ...currentBlock, columns });
  };

  const moveColumn = (fromIndex: number, toIndex: number) => {
    const columns = moveRowColumn(currentBlock.columns, fromIndex, toIndex);
    if (columns) setCurrentBlock({ ...currentBlock, columns });
  };

  const updateLeaf = (blockId: string, next: ContentBlock) => {
    setCurrentBlock({
      ...currentBlock,
      columns: updateRowLeaf(currentBlock.columns, blockId, next),
    });
  };

  return (
    <RowBlockEditor
      currentBlock={currentBlock}
      onAddColumn={addColumn}
      onRemoveColumn={removeColumn}
      onAddBlock={addBlock}
      onReorderBlock={reorderBlock}
      onRemoveBlock={removeBlock}
      onMoveColumn={moveColumn}
      onUpdateLeaf={updateLeaf}
    />
  );
}
