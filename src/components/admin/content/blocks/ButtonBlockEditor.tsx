'use client';

import type { Block } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import { isSafeHref } from '../is-safe-href';
import type { InlineBlockEditorProps } from './editor-props';

export function ButtonBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'button') return null;

  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block text-xs font-medium text-muted-foreground">
          Label
          <input
            type="text"
            value={block.label}
            onChange={(e) =>
              onUpdate(
                block.id,
                { label: e.target.value } as Partial<Block>,
                `type:label:${block.id}`
              )
            }
            className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
          />
        </label>
        <label className="block text-xs font-medium text-muted-foreground">
          Destination
          <input
            type="text"
            value={block.href}
            onChange={(e) =>
              onUpdate(
                block.id,
                { href: e.target.value } as Partial<Block>,
                `type:href:${block.id}`
              )
            }
            placeholder="/contact"
            className="mt-1 w-full rounded-lg border border-border px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-primary"
          />
        </label>
      </div>
      {/*
        Links are limited to this site's own domains. `sanitizeWPContent` already
        drops untrusted hrefs, so an out-of-domain URL here would appear to work
        in the editor and then silently vanish on publish.
      */}
      {block.href && !isSafeHref(block.href) && (
        <p role="alert" className="mt-2 text-xs font-medium text-accent-red">
          This link will be removed on publish — use a path like /contact, or a link to
          indivisiblefairoaks.org.
        </p>
      )}
    </div>
  );
}
