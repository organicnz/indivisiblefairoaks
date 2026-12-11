/** Numeric entities (`&#8217;`, `&#x2014;`) as the reader sees them. */
function decodeNumericEntity(value: string, radix: 10 | 16): string {
  const code: number = Number.parseInt(value, radix);
  return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
}

/**
 * Flatten inline HTML to text.
 *
 * This is the one reader used by the block definitions, the save's emptiness
 * checks and the word-count/reading-time readouts, so a block's text is the
 * text a reader sees in every surface.
 */
export function stripTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => decodeNumericEntity(hex, 16))
    .replace(/&#(\d+);/g, (_, decimal: string) => decodeNumericEntity(decimal, 10))
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
}
