'use client';

import type { ComposerBlock } from '../types';
import type { ComposerBlockFormProps } from './types';

export function StatComposerBlockForm({
  block,
  updateBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'stat' }>>) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Stat / Metric *</span>
          <input
            type="text"
            value={block.value}
            onChange={(e) => updateBlock(block.id, { value: e.target.value })}
            placeholder="e.g. $12,450 or 850+"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-black text-primary dark:text-primary-on-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          />
        </label>
        <label className="sm:col-span-2 block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Metric Label *</span>
          <input
            type="text"
            value={block.label}
            onChange={(e) => updateBlock(block.id, { label: e.target.value })}
            placeholder="e.g. Grassroots Funds Raised or Doors Knocked"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </label>
      </div>
      <label className="block text-[10px] font-black uppercase text-muted-foreground">
        <span className="block mb-1">Context / Explanation (Optional)</span>
        <input
          type="text"
          value={block.description || ''}
          onChange={(e) => updateBlock(block.id, { description: e.target.value })}
          placeholder="e.g. Across Carmichael, Fair Oaks, and Citrus Heights"
          className="w-full px-3 py-1.5 rounded-lg border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
        />
      </label>
    </div>
  );
}
