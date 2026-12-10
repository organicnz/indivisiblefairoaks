'use client';

import { useId } from 'react';
import { blockModuleFor } from '@/components/editor/blocks/block-module-registry';
import type { Block, ContentBlock } from '@/lib/blocks';
import { StudioSection } from '../ui';
import { BlockTypeConverter } from './BlockTypeConverter';
import type { LeafEditorIds } from './leaf-module-props';
import { LEAF_INSPECTOR_MODULES } from './leaf-modules';

/**
 * The content editors for one leaf block.
 *
 * Split from `BlockContentStudio` so the row editor can reuse this dispatch
 * without importing the component that renders the row editor. A column can
 * only hold leaves, so this is also the exact editor a nested block needs.
 */
export interface LeafContentStudioProps extends LeafEditorIds {
  currentBlock: ContentBlock;
  /** Leaf editors can only produce leaves; the row guard sits with the caller. */
  setCurrentBlock: (block: Block) => void;
}

export function LeafContentStudio({
  currentBlock,
  setCurrentBlock,
  headingTextId: explicitHeadingTextId,
  paragraphTextId: explicitParagraphTextId,
  imageSrcId: explicitImageSrcId,
  imageAltId: explicitImageAltId,
  imageCaptionId: explicitImageCaptionId,
  buttonLabelId: explicitButtonLabelId,
  buttonHrefId: explicitButtonHrefId,
  calloutTextId: explicitCalloutTextId,
  quoteTextId: explicitQuoteTextId,
  listItemsId: explicitListItemsId,
  codeTextId: explicitCodeTextId,
  tableHeadId: explicitTableHeadId,
  tableRowsId: explicitTableRowsId,
  unsupportedHtmlId: explicitUnsupportedHtmlId,
}: LeafContentStudioProps) {
  const autoHeadingId = useId();
  const autoParagraphId = useId();
  const autoImageSrcId = useId();
  const autoImageAltId = useId();
  const autoImageCaptionId = useId();
  const autoButtonLabelId = useId();
  const autoButtonHrefId = useId();
  const autoCalloutTextId = useId();
  const autoQuoteTextId = useId();
  const autoListItemsId = useId();
  const autoCodeTextId = useId();
  const autoTableHeadId = useId();
  const autoTableRowsId = useId();
  const autoUnsupportedHtmlId = useId();

  const LeafEditor = blockModuleFor(LEAF_INSPECTOR_MODULES, currentBlock.type);

  return (
    <div className="space-y-4">
      <BlockTypeConverter currentBlock={currentBlock} setCurrentBlock={setCurrentBlock} />

      <StudioSection title="Element Content & Copy" badge="Content">
        <LeafEditor
          currentBlock={currentBlock}
          setCurrentBlock={setCurrentBlock}
          headingTextId={explicitHeadingTextId || autoHeadingId}
          paragraphTextId={explicitParagraphTextId || autoParagraphId}
          imageSrcId={explicitImageSrcId || autoImageSrcId}
          imageAltId={explicitImageAltId || autoImageAltId}
          imageCaptionId={explicitImageCaptionId || autoImageCaptionId}
          buttonLabelId={explicitButtonLabelId || autoButtonLabelId}
          buttonHrefId={explicitButtonHrefId || autoButtonHrefId}
          calloutTextId={explicitCalloutTextId || autoCalloutTextId}
          quoteTextId={explicitQuoteTextId || autoQuoteTextId}
          listItemsId={explicitListItemsId || autoListItemsId}
          codeTextId={explicitCodeTextId || autoCodeTextId}
          tableHeadId={explicitTableHeadId || autoTableHeadId}
          tableRowsId={explicitTableRowsId || autoTableRowsId}
          unsupportedHtmlId={explicitUnsupportedHtmlId || autoUnsupportedHtmlId}
        />
      </StudioSection>
    </div>
  );
}
