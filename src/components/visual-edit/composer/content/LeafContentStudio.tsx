'use client';

import { useId } from 'react';
import { BLOCK_MODULES } from '@/components/editor/blocks/block-modules';
import type { ContentBlock } from '@/lib/blocks';
import { StudioSection } from '../ui';
import { BlockTypeConverter } from './BlockTypeConverter';
import type { LeafEditorIds, SetComposerBlock } from './leaf-module-props';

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
  setCurrentBlock: SetComposerBlock;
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

  const LeafEditor = BLOCK_MODULES[currentBlock.type].inspectorEditor;

  return (
    <div className="space-y-4">
      <BlockTypeConverter currentBlock={currentBlock} setCurrentBlock={setCurrentBlock} />

      <StudioSection title="Element Content & Copy" badge="Content">
        <LeafEditor
          // One instance per block. Without this, switching from an image whose
          // upload failed to a freshly selected image keeps the old refusal on
          // screen, because React reuses the component for the same slot.
          key={currentBlock.id}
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
