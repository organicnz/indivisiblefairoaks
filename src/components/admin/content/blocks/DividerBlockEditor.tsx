'use client';

import { BlockTypeMenu } from '../BlockTypeMenu';
import type { InlineBlockEditorProps } from './editor-props';

export function DividerBlockEditor({ block, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'divider') return null;
  return (
    <div className="flex items-center gap-3 px-3 py-3">
      <hr className="cw-divider my-0 flex-1" />
      <BlockTypeMenu block={block} onPick={onPickBlock} />
    </div>
  );
}
