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

/**
 * Write the draft block. A rich editor passes a history intent: `null` for a
 * discrete action (toolbar command, emoji, link), a coalescing key for typing,
 * or nothing for non-rich controls.
 */
export type SetComposerBlock = (block: Block, intent?: string | null) => void;

/** The prop bag every visual leaf module receives. */
export interface LeafInspectorModuleProps extends LeafEditorIds {
  currentBlock: ContentBlock;
  setCurrentBlock: SetComposerBlock;
}
