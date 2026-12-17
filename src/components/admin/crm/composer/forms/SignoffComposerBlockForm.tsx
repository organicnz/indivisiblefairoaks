'use client';

import type { ComposerBlock } from '../types';
import type { ComposerBlockFormProps } from './types';

export function SignoffComposerBlockForm({
  block,
  updateBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'signoff' }>>) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <label className="block text-[10px] font-black uppercase text-muted-foreground">
        <span className="block mb-1">Closing Salutation</span>
        <input
          type="text"
          value={block.closing}
          onChange={(e) => updateBlock(block.id, { closing: e.target.value })}
          placeholder="In solidarity,"
          className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
        />
      </label>
      <label className="block text-[10px] font-black uppercase text-muted-foreground">
        <span className="block mb-1">Organizer / Team Name</span>
        <input
          type="text"
          value={block.sender}
          onChange={(e) => updateBlock(block.id, { sender: e.target.value })}
          placeholder="Indivisible Fair Oaks Steering Committee"
          className="w-full px-3 py-1.5 rounded-lg border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
        />
      </label>
    </div>
  );
}
