/**
 * The body boundary between the block editor and every non-page consumer.
 *
 * `content.body` and `newsletters.body` now both hold block HTML, but rows
 * written before the newsletter editor shared the block model are plain text.
 * The public reader and the broadcast email have to accept both shapes without
 * guessing wrong. This module is the one place that decides which shape a
 * stored body has and how to convert it; block-to-markup rendering itself lives
 * in `src/lib/blocks/renderer.ts`.
 */
import { isBlockHtml, renderBlockDocument } from '@/lib/blocks/renderer';

export { isBlockHtml };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Turn a stored body into the HTML the block editor parses on open.
 *
 * An existing block body passes through unchanged. A legacy plain-text row is
 * escaped, split on blank lines, and given one paragraph per blank-line group;
 * a single newline becomes `<br>` so line breaks inside a paragraph survive.
 * Without this step `parseHtml` puts the entire legacy issue into one block and
 * the next edit silently destroys its paragraph structure.
 */
export function editorialBodyToEditorHtml(body: string): string {
  const trimmed = body.trim();
  if (!trimmed) return '';
  if (isBlockHtml(trimmed)) return trimmed;

  return trimmed
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

/**
 * Reduce a stored body to the plain text the email or a summary needs.
 *
 * Block HTML goes through the shared block renderer's email target, so every
 * block type contributes its own text projection from `BLOCK_DEFINITIONS`.
 * Legacy plain text is returned trimmed.
 */
export function editorialBodyPlainText(body: string): string {
  return renderBlockDocument(body, 'email').text;
}
