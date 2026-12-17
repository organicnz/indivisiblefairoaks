'use client';

import { ChevronDown } from 'lucide-react';
import { Editor } from '@/components/editor';
import type { ComposerBlock } from '../types';
import type { ComposerBlockFormProps, ComposerBlockTokenProps } from './types';

export const MERGE_TAGS = [
  { tag: '{{first_name}}', label: 'First Name' },
  { tag: '{{last_name}}', label: 'Last Name' },
  { tag: '{{district}}', label: 'Congressional District' },
  { tag: '{{city}}', label: 'City / Neighborhood' },
  { tag: '{{email}}', label: 'Email Address' },
];

export function TextComposerBlockForm({
  block,
  updateBlock,
  activeTokenBlockId,
  setActiveTokenBlockId,
  tokenPickerRef,
  tokenTriggerRef,
  insertTokenIntoBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'text' }>> & ComposerBlockTokenProps) {
  const tokenActive = activeTokenBlockId === block.id;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="block text-[10px] font-black uppercase text-muted-foreground">
          Message Content (Plain Text / Markdown)
        </span>
        <div className="relative" ref={tokenActive ? tokenPickerRef : undefined}>
          <button
            type="button"
            ref={tokenActive ? tokenTriggerRef : undefined}
            onClick={() => setActiveTokenBlockId(tokenActive ? null : block.id)}
            aria-expanded={tokenActive}
            aria-label="Insert personalization merge tag"
            className="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-muted hover:bg-surface-muted text-foreground flex items-center gap-1"
          >
            <span>+ Insert Tag</span>
            <ChevronDown size={11} />
          </button>
          {tokenActive && (
            <div
              role="group"
              aria-label="Available merge tags"
              data-testid="merge-tag-menu"
              className="absolute right-0 top-full mt-1 w-48 rounded-xl bg-surface-card border border-border shadow-lg p-1.5 z-20 space-y-0.5"
            >
              {MERGE_TAGS.map((t) => (
                <button
                  key={t.tag}
                  type="button"
                  onClick={() => insertTokenIntoBlock(block.id, t.tag)}
                  className="w-full text-left px-2 py-1 rounded text-[11px] hover:bg-surface-muted font-medium text-foreground flex items-center justify-between"
                >
                  <span>{t.label}</span>
                  <code className="text-[9px] font-mono text-muted-foreground">{t.tag}</code>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
      <Editor.Root
        id={`composer-text-${block.id}`}
        variant="email"
        value={block.content}
        onChange={(content) => updateBlock(block.id, { content })}
      >
        <Editor.Toolbar features={['emoji']} className="mb-1" />
        <Editor.Content
          rows={4}
          placeholder="Type message narrative, bullet points, or updates..."
          aria-label="Message Content"
          className="w-full px-3 py-2 rounded-xl border border-border text-xs text-foreground leading-relaxed font-sans placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
      </Editor.Root>
    </div>
  );
}
