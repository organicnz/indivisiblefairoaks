'use client';

import { UnsupportedBlockFields } from '@/components/editor/blocks/fields';
import type { Block } from '@/lib/blocks';

export interface UnsupportedBlockEditorProps {
  currentBlock: Extract<Block, { type: 'unsupported' }>;
  setCurrentBlock: (block: Block) => void;
  unsupportedHtmlId?: string;
}

/** The inspector adapter for preserved markup; the field is shared. */
export function UnsupportedBlockEditor({
  currentBlock,
  setCurrentBlock,
  unsupportedHtmlId,
}: UnsupportedBlockEditorProps) {
  return (
    <UnsupportedBlockFields
      surface="inspector"
      id={unsupportedHtmlId}
      html={currentBlock.html}
      onChange={(html) => setCurrentBlock({ ...currentBlock, html })}
    />
  );
}
