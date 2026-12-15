import type { Block, ContentBlock, RowBlock } from '@/lib/blocks';

/**
 * The undo intent for an admin row edit.
 *
 * A leaf keystroke must coalesce like a top-level keystroke (`type:<blockId>`).
 * A structural edit (column or leaf add/remove/reorder) must stay its own step,
 * so it returns null. A change to more than one leaf, or to the row's shape,
 * also returns null and is never silently merged.
 */
export function rowLeafEditIntent(previous: RowBlock, next: Block): string | null {
  if (next.type !== 'row') return null;
  if (previous.columns.length !== next.columns.length) return null;

  let changedId: string | null = null;
  for (let columnIndex = 0; columnIndex < previous.columns.length; columnIndex += 1) {
    const before = previous.columns[columnIndex];
    const after = next.columns[columnIndex];
    if (!before || !after || before.id !== after.id) return null;
    if (before.blocks.length !== after.blocks.length) return null;

    for (let blockIndex = 0; blockIndex < before.blocks.length; blockIndex += 1) {
      const left = before.blocks[blockIndex];
      const right = after.blocks[blockIndex];
      if (!left || !right || left.id !== right.id) return null;
      if (!sameLeafContent(left, right)) {
        if (changedId !== null) return null;
        changedId = left.id;
      }
    }
  }

  return changedId ? `type:${changedId}` : null;
}

/** Leaf blocks are small plain objects; a deep comparison is enough here. */
function sameLeafContent(left: ContentBlock, right: ContentBlock): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
