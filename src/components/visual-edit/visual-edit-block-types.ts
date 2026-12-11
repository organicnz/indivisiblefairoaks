import type { Block } from '@/lib/blocks';
import { blockDefinitionView, ROW_BLOCK_OPTION, VISUAL_BLOCK_TYPE_ORDER } from '@/lib/blocks';

/**
 * The visual Add menu's options.
 *
 * The order and labels are per-surface configuration on the shared definitions;
 * the type list itself is not repeated here. A new insertable type appears as
 * soon as it has a definition and a place in `VISUAL_BLOCK_TYPE_ORDER`.
 */
export const BLOCK_TYPE_OPTIONS: ReadonlyArray<{ type: Block['type']; label: string }> = [
  ...VISUAL_BLOCK_TYPE_ORDER.map((type) => ({
    type,
    label: blockDefinitionView(type).visualLabel,
  })),
  ROW_BLOCK_OPTION,
];
