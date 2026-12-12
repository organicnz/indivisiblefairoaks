'use client';

import type { Block } from '@/lib/blocks';
import { RichTextBlockEditor } from './RichTextEditor';

export interface CalloutBlockEditorProps {
  currentBlock: Extract<Block, { type: 'callout' }>;
  setCurrentBlock: (block: Block) => void;
  calloutTextId?: string;
}

export function CalloutBlockEditor({
  currentBlock,
  setCurrentBlock,
  calloutTextId,
}: CalloutBlockEditorProps) {
  return (
    <div className="space-y-3">
      <span className="block text-slate-300 font-bold">Callout Tone</span>
      <div className="flex gap-2">
        {(['info', 'action', 'warning'] as const).map((tone) => (
          <button
            key={tone}
            type="button"
            onClick={() => setCurrentBlock({ ...currentBlock, tone })}
            aria-pressed={currentBlock.tone === tone}
            className={`flex-1 py-1.5 rounded-lg font-bold border capitalize transition-colors ${
              currentBlock.tone === tone
                ? 'bg-accent-gold text-ink-strong border-accent-gold font-black'
                : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
            }`}
          >
            {tone}
          </button>
        ))}
      </div>
      {/*
        A callout stores the same inline HTML as a paragraph, so it gets the same
        editor. The old textarea exposed the stored tags to the writer and had
        no way to add a mark or a link.
      */}
      <RichTextBlockEditor
        id={calloutTextId}
        label="Callout Text"
        value={currentBlock.html}
        onChange={(html) => setCurrentBlock({ ...currentBlock, html })}
        placeholder="Write the callout…"
        variant="callout"
      />
    </div>
  );
}
