'use client';

import { buttonHrefWarning } from '@/components/editor/blocks/block-field-specs';
import type { Block } from '@/lib/blocks';
import { BlockTypeMenu } from '../BlockTypeMenu';
import { BlockTextField } from './BlockTextField';
import type { InlineBlockEditorProps } from './editor-props';

export function ButtonBlockEditor({ block, onUpdate, onPickBlock }: InlineBlockEditorProps) {
  if (block.type !== 'button') return null;

  const hrefWarning = buttonHrefWarning(block.href);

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
        in the editor and then silently vanish on publish. The rule and its
        wording come from `block-field-specs`, the same module the visual
        composer's inspector uses.
      */}
      {hrefWarning && (
        <p
          role="alert"
          data-testid="block-link-warning"
          className="mt-2 text-xs font-medium text-accent-red"
        >
          {hrefWarning}
        </p>
      )}
    </div>
  );
}
