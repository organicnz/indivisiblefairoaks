import {
  type BlockConversionContext,
  blockDefinitionView,
  convertLeafBlock,
  leafBlockContentText,
} from './definitions';
import { stripTags } from './text';
import type { CalloutTone, ContentBlock, HeadingLevel, LeafBlockType } from './types';

/**
 * Extract human-readable text or inner HTML from any block for preservation across conversions.
 */
export function extractBlockContentText(block: ContentBlock): string {
  return leafBlockContentText(block);
}

/**
 * Intelligent conversion between block types while preserving author content.
 *
 * For example:
 * - Converting Paragraph -> Heading preserves the authored copy.
 * - Converting Heading -> Callout wraps or keeps the copy with tone.
 * - Converting BulletList -> Paragraph joins list items.
 * - Converting Paragraph -> BulletList splits paragraphs/lines into list items.
 *
 * The target definition owns the new block's shape. This function only gathers
 * the content and options every target needs, so a new type adds no branch here.
 */
export function convertBlock(
  block: ContentBlock,
  targetType: LeafBlockType,
  options?: {
    headingLevel?: HeadingLevel;
    calloutTone?: CalloutTone;
  }
): ContentBlock {
  const defaults = blockDefinitionView(block.type).conversionDefaults?.(block);
  const currentLevel = defaults?.headingLevel;
  const currentTone = defaults?.calloutTone;

  const targetLevel = options?.headingLevel ?? currentLevel ?? 2;
  const targetTone = options?.calloutTone ?? currentTone ?? 'info';

  if (block.type === targetType) {
    /*
     * Rebuilding a block as its own type is a no-op unless the options name a
     * different heading level or callout tone. The target definition owns
     * those defaults, so this check stays generic as types gain options.
     */
    const targetDefaults = blockDefinitionView(targetType).conversionDefaults?.(block);
    const sameLevel =
      options?.headingLevel === undefined || options.headingLevel === targetDefaults?.headingLevel;
    const sameTone =
      options?.calloutTone === undefined || options.calloutTone === targetDefaults?.calloutTone;
    if (sameLevel && sameTone) return block;
  }

  const raw = extractBlockContentText(block);
  const plain = stripTags(raw).trim();
  /*
   * The design survives a conversion. It lives in the shell rather than the
   * markup now, so a conversion that rebuilt only the content would silently
   * strip a block's look — and the parser would read the new type as unstyled.
   * Structural classes change with the type; the serializer re-emits them.
   */
  const context: BlockConversionContext = {
    id: block.id,
    targetType,
    raw,
    plain,
    fallbackHtml: raw.trim() || 'Content',
    carried: block.shell ? { shell: block.shell } : {},
    headingLevel: targetLevel,
    calloutTone: targetTone,
  };
  return convertLeafBlock(context);
}
