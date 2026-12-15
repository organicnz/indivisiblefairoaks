'use client';

import { CalloutToneField } from '@/components/editor/blocks/fields';
import type { Block } from '@/lib/blocks';
import type { SetComposerBlock } from './leaf-module-props';
import { RichTextBlockEditor } from './RichTextEditor';

export interface CalloutBlockEditorProps {
  currentBlock: Extract<Block, { type: 'callout' }>;
  setCurrentBlock: SetComposerBlock;
  calloutTextId?: string;
}

export function CalloutBlockEditor({
  currentBlock,
  setCurrentBlock,
  calloutTextId,
}: CalloutBlockEditorProps) {
  return (
    <div className="space-y-3">
      <CalloutToneField
        surface="inspector"
        tone={currentBlock.tone}
        onChange={(tone) => setCurrentBlock({ ...currentBlock, tone }, null)}
      />
      {/*
        A callout stores the same inline HTML as a paragraph, so it gets the same
        editor. The old textarea exposed the stored tags to the writer and had
        no way to add a mark or a link.
      */}
      <RichTextBlockEditor
        id={calloutTextId}
        label="Callout Text"
        value={currentBlock.html}
        onChange={(html, intent) => setCurrentBlock({ ...currentBlock, html }, intent)}
        placeholder="Write the callout…"
        variant="callout"
      />
    </div>
  );
}
