'use client';

import type { Block } from '@/lib/blocks';
import type { SetComposerBlock } from './leaf-module-props';
import { RichTextBlockEditor } from './RichTextEditor';

export interface QuoteBlockEditorProps {
  currentBlock: Extract<Block, { type: 'quote' }>;
  setCurrentBlock: SetComposerBlock;
  quoteTextId?: string;
}

export function QuoteBlockEditor({
  currentBlock,
  setCurrentBlock,
  quoteTextId,
}: QuoteBlockEditorProps) {
  return (
    <RichTextBlockEditor
      id={quoteTextId}
      label="Quote Content"
      value={currentBlock.html}
      onChange={(html, intent) => setCurrentBlock({ ...currentBlock, html }, intent)}
      placeholder="Write the quote…"
      variant="quote"
    />
  );
}
