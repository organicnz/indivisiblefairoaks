'use client';

import type { Block } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import { isSafeHref } from '../is-safe-href';
import { BlockTextField } from './BlockTextField';
import type { InlineBlockEditorProps } from './editor-props';

export function ButtonBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'button') return null;

  return (
    <div className="rounded-xl border border-border bg-surface-muted p-3">
      <BlockTypeMenu block={block} onPick={onPickBlock} />
      <div className="grid gap-2 sm:grid-cols-2">
        <BlockTextField
          field="button-label"
          value={block.label}
          onChange={(label) =>
            onUpdate(block.id, { label } as Partial<Block>, `type:label:${block.id}`)
          }
        />
        <BlockTextField
          field="button-destination"
          value={block.href}
          onChange={(href) =>
            onUpdate(block.id, { href } as Partial<Block>, `type:href:${block.id}`)
          }
        />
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
