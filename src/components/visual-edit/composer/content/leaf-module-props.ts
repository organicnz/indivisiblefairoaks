import type { Block, ContentBlock } from '@/lib/blocks';

/** Optional DOM ids the composer's own labels point at. */
export interface LeafEditorIds {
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

/** The prop bag every visual leaf module receives. */
export interface LeafInspectorModuleProps extends LeafEditorIds {
  currentBlock: ContentBlock;
  setCurrentBlock: (block: Block) => void;
}
