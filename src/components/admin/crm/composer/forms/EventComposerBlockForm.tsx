'use client';

import type { ComposerBlock } from '../types';
import type { ComposerBlockFormProps } from './types';

export function EventComposerBlockForm({
  block,
  updateBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'event' }>>) {
  return (
    <div className="space-y-3">
      <label className="block text-[10px] font-black uppercase text-muted-foreground">
        <span className="block mb-1">Event Title</span>
        <input
          type="text"
          value={block.title}
          onChange={(e) => updateBlock(block.id, { title: e.target.value })}
          placeholder="e.g. Saturday Rally for Democracy"
          className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
        />
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Date & Time</span>
          <input
            type="text"
            value={block.date}
            onChange={(e) => updateBlock(block.id, { date: e.target.value })}
            placeholder="Saturday, Oct 14 · 10am"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </label>
        <label className="sm:col-span-2 block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Location / Venue</span>
          <input
            type="text"
            value={block.location}
            onChange={(e) => updateBlock(block.id, { location: e.target.value })}
            placeholder="Carmichael Park Main Pavilion"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </label>
      </div>
    </div>
  );
}
