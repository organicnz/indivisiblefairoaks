import { type Block, parseHtml, serializeBlocks } from '@/lib/blocks';
import { sectionLabelForBlock } from '@/lib/visual-sections';
import type { ModifiedBlockItem } from './VisualDiffModal';

/**
 * The blocks whose rendered body differs from the saved document.
 *
 * The comparison is by block id and serialized body, so a moved block is not
 * reported as edited and a re-ordered page is not a content change.
 */
export function buildModifiedBlocks(
  blocks: Block[],
  dirty: boolean,
  savedBody: string
): ModifiedBlockItem[] {
  if (!dirty) return [];
  const initialBlocks = savedBody ? parseHtml(savedBody) : [];
  const initialMap = new Map(initialBlocks.map((b) => [b.id, serializeBlocks([b])]));
  const currentMap = new Map(blocks.map((b) => [b.id, serializeBlocks([b])]));
  const list: ModifiedBlockItem[] = [];
  for (const b of blocks) {
    const initSerialized = initialMap.get(b.id);
    if (!initSerialized) {
      list.push({ blockId: b.id, type: b.type, label: `Added: ${sectionLabelForBlock(b)}` });
    } else if (initSerialized !== serializeBlocks([b])) {
      list.push({ blockId: b.id, type: b.type, label: sectionLabelForBlock(b) });
    }
  }
  for (const initB of initialBlocks) {
    if (!currentMap.has(initB.id)) {
      list.push({
        blockId: initB.id,
        type: initB.type,
        label: `Deleted: ${sectionLabelForBlock(initB)}`,
      });
    }
  }
  return list;
}
