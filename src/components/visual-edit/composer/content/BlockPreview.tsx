'use client';

import { BLOCK_MODULES } from '@/components/editor/blocks/block-modules';
import type { Block } from '@/lib/blocks';

/**
 * The composer's block preview.
 *
 * Leaf previews live on `BLOCK_MODULES`, beside the definition, inline editor
 * and inspector for the same type. This component only owns the container case
 * and dispatch, so a new leaf type cannot compile without a preview.
 */
export function BlockPreview({ block }: { block: Block }) {
  if (block.type === 'row') {
    return (
      <div
        data-testid="composer-preview-row"
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${block.columns.length}, minmax(0, 1fr))` }}
      >
        {block.columns.map((column, index) => (
          <div
            key={column.id}
            data-testid={`composer-preview-column-${index}`}
            className="min-w-0 space-y-1 rounded border border-current/20 p-1.5"
          >
            {column.blocks.length === 0 ? (
              <p className="text-[9px] italic opacity-60">Empty column</p>
            ) : (
              column.blocks.map((child) => <BlockPreview key={child.id} block={child} />)
            )}
          </div>
        ))}
      </div>
    );
  }

  const Preview = BLOCK_MODULES[block.type].preview;
  return <Preview block={block} />;
}
