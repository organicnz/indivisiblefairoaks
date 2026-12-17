'use client';

import { Editor } from '@/components/editor';
import type { CalloutBlock, ComposerBlock } from '../types';
import type { ComposerBlockFormProps } from './types';

export function CalloutComposerBlockForm({
  block,
  updateBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'callout' }>>) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="sm:col-span-2 block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Callout Header</span>
          <input
            type="text"
            value={block.title || ''}
            onChange={(e) => updateBlock(block.id, { title: e.target.value })}
            placeholder="e.g. Urgent Vote / Notice"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </label>
        <label className="block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Callout Style</span>
          <select
            value={block.variant || 'info'}
            onChange={(e) =>
              updateBlock(block.id, {
                variant: e.target.value as CalloutBlock['variant'],
              })
            }
            className="w-full px-2.5 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          >
            <option value="info">Info (Blue)</option>
            <option value="alert">Alert (Amber)</option>
            <option value="success">Success / Match (Green)</option>
          </select>
        </label>
      </div>
      <div>
        <label
          htmlFor={`composer-callout-${block.id}`}
          className="block text-[10px] font-black uppercase text-muted-foreground mb-1"
        >
          Callout Message
        </label>
        <Editor.Root
          id={`composer-callout-${block.id}`}
          variant="email"
          value={block.text}
          onChange={(text) => updateBlock(block.id, { text })}
        >
          <Editor.Toolbar features={['emoji']} className="mb-1" />
          <Editor.Content
            rows={2}
            placeholder="Key takeaway, challenge deadline, or call script..."
            className="w-full px-3 py-2 rounded-xl border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </Editor.Root>
      </div>
    </div>
  );
}
