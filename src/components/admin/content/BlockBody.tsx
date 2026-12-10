'use client';

import { blockModuleFor } from '@/components/editor/blocks/block-module-registry';
import { INLINE_BLOCK_MODULES, type InlineBlockEditorProps } from './blocks/registry';

export type { InlineBlockEditorProps } from './blocks/registry';

/**
 * The inline body for one block.
 *
 * The per-type markup lives in `./blocks/*`; this component only chooses the
 * module. A row never reaches here because the row card owns its own layout.
 */
export function BlockBody(props: InlineBlockEditorProps) {
  if (props.block.type === 'row') return null;
  const Module = blockModuleFor(INLINE_BLOCK_MODULES, props.block.type);
  return <Module {...props} />;
}
