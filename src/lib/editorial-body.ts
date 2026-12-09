/**
 * The body boundary between the block editor and every non-page consumer.
 *
 * `content.body` and `newsletters.body` now both hold block HTML, but rows
 * written before the newsletter editor shared the block model are plain text.
 * The public reader and the broadcast email have to accept both shapes without
 * guessing wrong. This module is the one place that decides which shape a
 * stored body has and how to convert or reduce it.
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function decodeEntities(value: string): string {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/gi, '&');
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
 * Keep a link's destination in the plain-text email copy. A call-to-action
 * block otherwise becomes a label with no way to follow it.
 */
function keepLinkTargets(html: string): string {
  return html.replace(
    /<a\b([^>]*)>([\s\S]*?)<\/a>/gi,
    (_match, attributes: string, label: string) => {
      const hrefMatch = attributes.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
      const href = (hrefMatch?.[1] ?? hrefMatch?.[2] ?? hrefMatch?.[3] ?? '').trim();
      const text = label.replace(/<[^>]+>/g, '').trim();
      if (!href || !text) return text;
      // Never put an unsafe scheme into outbound copy, even if a legacy row
      // predates the sanitizer.
      if (!/^(?:https?:|mailto:|tel:|\/|#)/i.test(href)) return text;
      return text === href ? text : `${text} (${href})`;
    }
  );
}

/**
 * Reduce a stored body to the plain text an email or a summary needs.
 *
 * The order matters: block closers become blank lines before tags are stripped,
 * so `<p>one</p><p>two</p>` becomes two paragraphs rather than `onetwo`. Table
 * cells keep a separator so a table stays readable, and links keep their
 * destination because a button is only useful if the email says where it goes.
 */
export function editorialBodyPlainText(body: string): string {
  const trimmed = body.trim();
  if (!trimmed) return '';
  if (!isBlockHtml(trimmed)) return trimmed;

  return decodeEntities(
    trimmed
      // A stored body is sanitized before it reaches a reader, but the email
      // copy must not turn a legacy script or style block into visible text.
      .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
      .replace(/<a\b[^>]*>[\s\S]*?<\/a>/gi, keepLinkTargets)
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:td|th)>/gi, ' | ')
      .replace(/<\/(?:p|div|h[1-6]|li|tr|blockquote|figure)>/gi, '\n\n')
      .replace(/<[^>]+>/g, '')
  )
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]*\|[ \t]*(?=\n|$)/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
