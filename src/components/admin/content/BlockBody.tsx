'use client';

import { BLOCK_MODULES } from '@/components/editor/blocks/block-modules';
import { validateLeafBlock } from '@/lib/blocks';
import type { InlineBlockEditorProps } from './blocks/editor-props';

export type { InlineBlockEditorProps } from './blocks/editor-props';

/**
 * The inline body for one block.
 *
 * The per-type markup lives in `./blocks/*`; this component only chooses the
 * module from the one registry that also carries its definition. A row never
 * reaches here because the row card owns its own layout.
 */
export function BlockBody(props: InlineBlockEditorProps) {
  if (props.block.type === 'row') return null;
  const Module = BLOCK_MODULES[props.block.type].inlineEditor;
  const validation = validateLeafBlock(props.block);
  return (
    <>
      {!validation.ok ? (
        <p role="alert" className="mb-1 text-[11px] font-medium text-accent-red">
          {validation.reason}
        </p>
      ) : null}
      <Module {...props} />
    </>
  );
}
