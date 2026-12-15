import { renderLeafBlockEmail } from './definitions';
import { parseHtml } from './parse';
import { meaningfulBlocks, serializeBlocks } from './serialize';
import type { Block } from './types';

/**
 * The one block-document renderer.
 *
 * A persisted body is block HTML produced by `serializeBlocks` from the block
 * definitions. The public reader renders that same model for web, and the
 * bulletin email renders the same model's plain-text projection for email.
 * Both targets dispatch through this module: a block type is added in
 * `BLOCK_DEFINITIONS` with its web `render` and email `renderEmail`, and every
 * surface gets it without a per-consumer switch or tag regex.
 */

/**
 * A conservative block-HTML test. It matches only block-level elements the
 * canonical serializer emits, never inline tags, so prose such as
 * `Contact <a@example.org> today.` stays text instead of becoming markup.
 */
const BLOCK_TAG =
  /<(?:p|h[1-6]|ul|ol|li|blockquote|figure|figcaption|table|thead|tbody|tr|td|th|pre|hr|div|img)\b/i;

export function isBlockHtml(body: string): boolean {
  return BLOCK_TAG.test(body);
}

export type BlockRenderTarget = 'web' | 'email';

function renderRowForEmail(row: Extract<Block, { type: 'row' }>): string {
  return row.columns
    .map((column) => renderBlocksForEmail(column.blocks))
    .filter(Boolean)
    .join('\n\n');
}

/** Render a block list for email as the plain-text copy the sender delivers. */
export function renderBlocksForEmail(blocks: Block[]): string {
  return meaningfulBlocks(blocks)
    .map((block) => (block.type === 'row' ? renderRowForEmail(block) : renderLeafBlockEmail(block)))
    .map((part) => part.trim())
    .filter(Boolean)
    .join('\n\n')
    .trim();
}

/** Render a stored block body for the email target. */
export function renderBlockDocument(body: string, target: 'email'): { text: string };
/** Render a stored block body for the public web reader. */
export function renderBlockDocument(body: string, target: 'web'): { html: string };
export function renderBlockDocument(
  body: string,
  target: BlockRenderTarget
): { html?: string; text?: string };
export function renderBlockDocument(
  body: string,
  target: BlockRenderTarget
): { html?: string; text?: string } {
  const trimmed = body.trim();
  if (!trimmed) return target === 'email' ? { text: '' } : { html: '' };
  if (!isBlockHtml(trimmed)) {
    // Legacy plain-text bodies stay outside the block model; the public reader
    // renders them as paragraphs and email carries the text unchanged.
    return target === 'email' ? { text: trimmed } : { html: trimmed };
  }

  const blocks = parseHtml(trimmed);
  if (target === 'email') return { text: renderBlocksForEmail(blocks) };

  /*
   * Canonical block HTML is re-emitted from the model, so the reader's markup
   * comes from the same renderer as the editor save. Migrated legacy bodies
   * whose wrappers the parser lifts (a `<div>` around a single paragraph, say)
   * keep their stored markup until an editor save rewrites them; falling back
   * here avoids changing an untouched public page.
   */
  const canonical = serializeBlocks(blocks);
  return { html: canonical === trimmed ? canonical : trimmed };
}
