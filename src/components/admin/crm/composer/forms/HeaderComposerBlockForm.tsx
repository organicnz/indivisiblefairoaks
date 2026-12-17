'use client';

import type { ComposerBlock } from '../types';
import type { ComposerBlockFormProps } from './types';

export function HeaderComposerBlockForm({
  block,
  updateBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'header' }>>) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
        <label className="sm:col-span-3 block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Eyebrow Badge (Optional)</span>
          <input
            type="text"
            value={block.eyebrow || ''}
            onChange={(e) => updateBlock(block.id, { eyebrow: e.target.value })}
            placeholder="e.g. RALLY ALERT or BREAKING"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </label>
        <label className="block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Hierarchy</span>
          <select
            value={block.level || 1}
            onChange={(e) => updateBlock(block.id, { level: Number(e.target.value) as 1 | 2 })}
            className="w-full px-2.5 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          >
            <option value={1}>H1 (Main Title)</option>
            <option value={2}>H2 (Section Header)</option>
          </select>
        </label>
      </div>
      <label className="block text-[10px] font-black uppercase text-muted-foreground">
        <span className="block mb-1">Headline Text</span>
        <input
          type="text"
          value={block.heading}
          onChange={(e) => updateBlock(block.id, { heading: e.target.value })}
          placeholder="e.g. Stand Up for Democracy in Fair Oaks"
          className="w-full px-3 py-2 rounded-xl border border-border text-sm font-black text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
      </label>
    </div>
  );
}
