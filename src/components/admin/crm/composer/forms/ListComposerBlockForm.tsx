'use client';

import { Plus, Trash2 } from 'lucide-react';
import type { ComposerBlock, ListBlock } from '../types';
import type { ComposerBlockFormProps } from './types';

export function ListComposerBlockForm({
  block,
  updateBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'list' }>>) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-black uppercase text-muted-foreground">List Items</span>
        <select
          value={block.style}
          aria-label="List formatting style"
          onChange={(e) =>
            updateBlock(block.id, {
              style: e.target.value as ListBlock['style'],
            })
          }
          className="px-2 py-0.5 rounded text-[10px] font-bold border border-border text-foreground"
        >
          <option value="bullet">Bullet Points (•)</option>
          <option value="numbered">Numbered List (1, 2, 3)</option>
        </select>
      </div>
      <div className="space-y-2">
        {block.items.map((item, itemIdx) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: dynamic form inputs without permanent database IDs
          <div key={itemIdx} className="flex items-center gap-2">
            <span className="text-[11px] font-mono text-muted-foreground w-4 text-right">
              {block.style === 'numbered' ? `${itemIdx + 1}.` : '•'}
            </span>
            <input
              type="text"
              value={item}
              onChange={(e) => {
                const nextItems = [...block.items];
                nextItems[itemIdx] = e.target.value;
                updateBlock(block.id, { items: nextItems });
              }}
              placeholder="List item copy..."
              className="flex-1 px-3 py-1.5 rounded-lg border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
            <button
              type="button"
              onClick={() => {
                const nextItems = block.items.filter((_, i) => i !== itemIdx);
                updateBlock(block.id, {
                  items: nextItems.length ? nextItems : [''],
                });
              }}
              className="p-1 text-muted-foreground hover:text-red-600 dark:hover:text-red-400 rounded"
              title="Delete item"
              aria-label={`Delete list item ${itemIdx + 1}`}
            >
              <Trash2 size={13} />
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => updateBlock(block.id, { items: [...block.items, ''] })}
          className="text-[10px] font-bold text-primary dark:text-primary-on-dark hover:underline flex items-center gap-1 mt-1"
        >
          <Plus size={11} /> Add another item
        </button>
      </div>
    </div>
  );
}
