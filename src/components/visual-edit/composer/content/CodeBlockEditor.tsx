'use client';

import { CodeBlockFields } from '@/components/editor/blocks/fields';
import type { Block } from '@/lib/blocks';

export interface CodeBlockEditorProps {
  currentBlock: Extract<Block, { type: 'code' }>;
  setCurrentBlock: (block: Block) => void;
  codeTextId?: string;
}

export function CodeBlockEditor({
  currentBlock,
  setCurrentBlock,
  codeTextId,
}: CodeBlockEditorProps) {
  return (
    <div className="space-y-2">
      <CodeBlockFields
        surface="inspector"
        id={codeTextId}
        value={currentBlock.text}
        onChange={(text) => setCurrentBlock({ ...currentBlock, text })}
      />
    </div>
  );
}
