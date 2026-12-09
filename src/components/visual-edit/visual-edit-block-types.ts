import type { Block } from '@/lib/blocks';

/**
 * The canonical block-type list for the sidebar's Add Block menu and the
 * section editor's type selector. One list, not two: a type added here and not
 * to the selector can be created but never converted back to.
 */
export const BLOCK_TYPE_OPTIONS: ReadonlyArray<{ type: Block['type']; label: string }> = [
  { type: 'paragraph', label: 'Paragraph Text' },
  { type: 'heading', label: 'Heading' },
  { type: 'bulletList', label: 'Bullet List' },
  { type: 'orderedList', label: 'Numbered Steps' },
  { type: 'image', label: 'Image (Supabase S3)' },
  { type: 'table', label: 'Data Table' },
  { type: 'callout', label: 'Callout / Alert' },
  { type: 'button', label: 'Button CTA' },
  { type: 'quote', label: 'Quote' },
  { type: 'code', label: 'Code' },
  { type: 'divider', label: 'Divider' },
  { type: 'row', label: 'Row / Columns' },
];
