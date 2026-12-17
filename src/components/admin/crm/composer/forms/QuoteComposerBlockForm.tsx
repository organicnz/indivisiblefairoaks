'use client';

import { Editor } from '@/components/editor';
import type { ComposerBlock } from '../types';
import type { ComposerBlockFormProps } from './types';

export function QuoteComposerBlockForm({
  block,
  updateBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'quote' }>>) {
  return (
    <div className="space-y-3">
      <div>
        <label
          htmlFor={`composer-quote-${block.id}`}
          className="block text-[10px] font-black uppercase text-muted-foreground mb-1"
        >
          Quote Copy *
        </label>
        <Editor.Root
          id={`composer-quote-${block.id}`}
          variant="email"
          value={block.quote}
          onChange={(quote) => updateBlock(block.id, { quote })}
        >
          <Editor.Toolbar features={['emoji']} className="mb-1" />
          <Editor.Content
            rows={2}
            placeholder="Inspiring quote from an organizer, constituent, or speaker..."
            className="w-full px-3 py-2 rounded-xl border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </Editor.Root>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Author / Speaker *</span>
          <input
            type="text"
            value={block.author}
            onChange={(e) => updateBlock(block.id, { author: e.target.value })}
            placeholder="e.g. Maria Gonzalez"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </label>
        <label className="block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Role / Title (Optional)</span>
          <input
            type="text"
            value={block.role || ''}
            onChange={(e) => updateBlock(block.id, { role: e.target.value })}
            placeholder="e.g. Fair Oaks Volunteer Coordinator"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </label>
      </div>
    </div>
  );
}
