import {
  Code,
  Heading2,
  Image as ImageIcon,
  Info,
  Layers,
  List,
  ListOrdered,
  type LucideIcon,
  Minus,
  MousePointerClick,
  Quote,
  Table,
  Type,
} from 'lucide-react';
import type { ContentBlockType, InsertableBlockType } from '@/lib/blocks';

/**
 * One icon per insertable block type.
 *
 * The slash menu and the visual navigator both read this map, so a new block
 * type gets one icon rather than one per surface.
 */
export const BLOCK_ICONS: Record<InsertableBlockType, LucideIcon> = {
  paragraph: Type,
  heading: Heading2,
  bulletList: List,
  orderedList: ListOrdered,
  quote: Quote,
  callout: Info,
  button: MousePointerClick,
  image: ImageIcon,
  table: Table,
  code: Code,
  divider: Minus,
};

/** The icon for any block, including the row container and preserved markup. */
export function blockIconFor(type: ContentBlockType): LucideIcon {
  if (type === 'row') return Layers;
  return BLOCK_ICONS[type as InsertableBlockType] ?? Layers;
}
