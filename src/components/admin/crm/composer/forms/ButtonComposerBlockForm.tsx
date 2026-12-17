'use client';

import type { ComposerBlock } from '../types';
import type { ComposerBlockFormProps } from './types';

export function ButtonComposerBlockForm({
  block,
  updateBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'button' }>>) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label className="block text-[10px] font-black uppercase text-muted-foreground">
        <span className="block mb-1">Button Label</span>
        <input
          type="text"
          value={block.label}
          onChange={(e) => updateBlock(block.id, { label: e.target.value })}
          placeholder="e.g. RSVP for Town Hall"
          className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
        />
      </label>
      <label className="block text-[10px] font-black uppercase text-muted-foreground">
        <span className="block mb-1">Target Destination URL</span>
        <input
          type="url"
          value={block.url}
          onChange={(e) => updateBlock(block.id, { url: e.target.value })}
          placeholder="https://indivisiblefairoaks.org/actions"
          className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
        />
      </label>
    </div>
  );
}
