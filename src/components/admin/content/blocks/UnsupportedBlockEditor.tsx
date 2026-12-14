'use client';

import { UnsupportedBlockFields } from '@/components/editor/blocks/fields';
import type { InlineBlockEditorProps } from './editor-props';

/**
 * The inline adapter for preserved markup. It is read-only on this surface, and
 * the card is the shared field, so it cannot promise an edit the inspector does
 * not make.
 */
export function UnsupportedBlockEditor({ block }: InlineBlockEditorProps) {
  if (block.type !== 'unsupported') return null;

  return <UnsupportedBlockFields surface="inline" html={block.html} />;
}
