/**
 * Count, segment, and truncate by Unicode grapheme cluster.
 *
 * Editorial limits must measure what a reader sees, not UTF-16 code units:
 * `'👨‍👩‍👧‍👦'.length` is 11, but the family is one grapheme. A `maxLength`
 * or `value.length` check can therefore cut a skin-tone modifier, a flag, or a
 * ZWJ sequence in half and still report the wrong remaining count.
 *
 * `Intl.Segmenter` with `granularity: 'grapheme'` implements UAX #29 and is
 * the primary path. The fallback is deliberately limited to the sequences
 * this repository stores today: combining marks, variation selectors, emoji
 * modifiers, regional-indicator flags, keycaps, tag sequences, ZWJ sequences,
 * Hangul jamo, common Indic viramas, prepends, and CRLF. It is not a full UAX
 * #29 implementation for every script; a runtime without `Intl.Segmenter`
 * should be treated as a compatibility fallback, not as the desired
 * measurement.
 *
 * Keep this module pure: it is shared by client counters and server schema
 * refinements, so it must not read the DOM, React, or environment variables.
 */

/** The small part of `Intl.Segmenter` this module needs. */
type GraphemeSegment = { segment: string; index: number };
type GraphemeSegmenter = {
  segment(input: string): Iterable<GraphemeSegment>;
};

const ZERO_WIDTH_JOINER = '\u200D';
const COMBINING_MARK = /\p{M}/u;
const EMOJI_MODIFIER = /[\u{1F3FB}-\u{1F3FF}]/u;
const REGIONAL_INDICATOR = /[\u{1F1E6}-\u{1F1FF}]/u;
const VARIATION_SELECTOR = /[\uFE0E\uFE0F\u{E0100}-\u{E01EF}]/u;
const TAG_CHARACTER = /[\u{E0020}-\u{E007F}]/u;
const PREPEND =
  /[\u0600-\u0605\u06DD\u070F\u0890-\u0891\u08E2\u0D4E\u{110BD}\u{110CD}\u{111C2}\u{111C3}\u{1193F}\u{11941}\u{11A3A}\u{11A84}-\u{11A89}\u{11D46}\u{11F02}]/u;
const INDIC_LETTER =
  /[\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}\p{Script=Gujarati}\p{Script=Oriya}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Thai}\p{Script=Lao}\p{Script=Tibetan}\p{Script=Myanmar}\p{Script=Khmer}\p{Script=Balinese}\p{Script=Javanese}\p{Script=Sundanese}\p{Script=Batak}\p{Script=Tai_Tham}]/u;
const EXTENDED_PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

/**
 * Virama/linker code points from the scripts used in chapter copy. This is a
 * curated subset, not the full Unicode `InCB=Linker` set; the runtime segmenter
 * is still the authority when it is available.
 */
const VIRAMAS = new Set([
  0x094d, 0x09cd, 0x0a4d, 0x0acd, 0x0b4d, 0x0bcd, 0x0c4d, 0x0ccd, 0x0d4d, 0x0dca, 0x0e3a, 0x0eba,
  0x0f84, 0x1039, 0x103a, 0x1714, 0x1734, 0x17d2, 0x1a60, 0x1b44, 0x1baa, 0x1bab, 0x1bf2, 0x1bf3,
  0x2d7f, 0xa806, 0xa82c, 0xa8c4, 0xa953, 0xa9c0, 0xaaf6, 0xabed, 0x10a3f, 0x11046, 0x11070,
  0x1107f, 0x110b9, 0x11133, 0x11134, 0x111c0, 0x11235, 0x112ea, 0x1134d, 0x11442, 0x11446, 0x114c2,
  0x115bf, 0x1163f, 0x116b6, 0x1172b, 0x11839, 0x1193d, 0x1193e, 0x119e0, 0x11a34, 0x11a47, 0x11a99,
  0x11c3f, 0x11d44, 0x11d45, 0x11d97, 0x11f41, 0x11f42,
]);

function isPrepend(value: string): boolean {
  return PREPEND.test(value);
}

function isVirama(value: string): boolean {
  return VIRAMAS.has(value.codePointAt(0) as number);
}

function hangulType(value: string): 'L' | 'V' | 'T' | 'LV' | 'LVT' | null {
  const codePoint = value.codePointAt(0) as number;

  if (
    (codePoint >= 0x1100 && codePoint <= 0x115f) ||
    (codePoint >= 0xa960 && codePoint <= 0xa97c)
  ) {
    return 'L';
  }
  if (
    (codePoint >= 0x1160 && codePoint <= 0x11a7) ||
    (codePoint >= 0xd7b0 && codePoint <= 0xd7c6)
  ) {
    return 'V';
  }
  if (
    (codePoint >= 0x11a8 && codePoint <= 0x11ff) ||
    (codePoint >= 0xd7cb && codePoint <= 0xd7fb)
  ) {
    return 'T';
  }
  if (codePoint >= 0xac00 && codePoint <= 0xd7a3) {
    return (codePoint - 0xac00) % 28 === 0 ? 'LV' : 'LVT';
  }

  return null;
}

function extendsHangul(previous: string, current: string): boolean {
  const previousType = hangulType(previous);
  const currentType = hangulType(current);
  if (previousType === null || currentType === null) return false;

  if (previousType === 'L') {
    return (
      currentType === 'L' || currentType === 'V' || currentType === 'LV' || currentType === 'LVT'
    );
  }
  if (previousType === 'LV' || previousType === 'V') {
    return currentType === 'V' || currentType === 'T';
  }
  return (previousType === 'LVT' || previousType === 'T') && currentType === 'T';
}

let cachedSegmenter: GraphemeSegmenter | null | undefined;

/**
 * Resolve the runtime segmenter once. A constructor that throws is treated as
 * unavailable rather than allowed to break every editor counter.
 */
function getSegmenter(): GraphemeSegmenter | null {
  if (cachedSegmenter !== undefined) return cachedSegmenter;

  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') {
    cachedSegmenter = null;
    return cachedSegmenter;
  }

  try {
    const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
    cachedSegmenter = {
      segment: (input) => segmenter.segment(input),
    };
  } catch {
    cachedSegmenter = null;
  }

  return cachedSegmenter;
}

function isRegionalIndicatorPair(codePoint: string, cluster: string): boolean {
  return (
    REGIONAL_INDICATOR.test(codePoint) &&
    REGIONAL_INDICATOR.test(cluster) &&
    Array.from(cluster).length === 1
  );
}

function endsWithJoinerAfterPictographic(cluster: string): boolean {
  const points = Array.from(cluster);
  // The last point is the joiner. Walk back over extenders (emoji variation
  // selectors and combining marks) to find the pictograph it belongs to.
  for (let index = points.length - 2; index >= 0; index -= 1) {
    const point = points[index] as string;
    if (EXTENDED_PICTOGRAPHIC.test(point)) return true;
    if (VARIATION_SELECTOR.test(point) || COMBINING_MARK.test(point)) continue;
    return false;
  }
  return false;
}

function extendsCluster(codePoint: string, cluster: string, previous: string): boolean {
  if (isPrepend(previous)) return true;
  if (extendsHangul(previous, codePoint)) return true;

  if (
    COMBINING_MARK.test(codePoint) ||
    VARIATION_SELECTOR.test(codePoint) ||
    EMOJI_MODIFIER.test(codePoint) ||
    TAG_CHARACTER.test(codePoint)
  ) {
    return true;
  }

  // A ZWJ joins the next code point to the cluster. Appending the joiner
  // itself is what makes the next iteration see `cluster.endsWith(ZWJ)`.
  if (codePoint === ZERO_WIDTH_JOINER) return true;
  // ZWJ joins a pictograph, not arbitrary following text. Without both checks
  // a stray joiner made the following space part of the same cluster, and a
  // virama + ZWJ before an emoji looked like an emoji sequence.
  if (cluster.endsWith(ZERO_WIDTH_JOINER)) {
    return EXTENDED_PICTOGRAPHIC.test(codePoint) && endsWithJoinerAfterPictographic(cluster);
  }

  return isRegionalIndicatorPair(codePoint, cluster);
}

/**
 * Best-effort UAX #29 subset used only when `Intl.Segmenter` is unavailable.
 *
 * The code point iterator matters: `for...of` walks code points, so an emoji
 * outside the BMP arrives as one string rather than two surrogate halves.
 */
function segmentWithoutIntl(input: string): string[] {
  const segments: string[] = [];
  let cluster = '';
  let previous = '';
  /** A virama opens a conjunct; nukta/ZWJ may sit between it and the letter. */
  let viramaOpen = false;

  for (const codePoint of input) {
    if (cluster === '') {
      cluster = codePoint;
      previous = codePoint;
      viramaOpen = isVirama(codePoint);
      continue;
    }

    if (viramaOpen) {
      if (codePoint === ZERO_WIDTH_JOINER || COMBINING_MARK.test(codePoint)) {
        cluster += codePoint;
        previous = codePoint;
        continue;
      }
      if (INDIC_LETTER.test(codePoint)) {
        cluster += codePoint;
        previous = codePoint;
        viramaOpen = false;
        continue;
      }
      viramaOpen = false;
    }

    if (codePoint === '\n' && cluster.endsWith('\r')) {
      cluster += codePoint;
      previous = codePoint;
      continue;
    }

    if (extendsCluster(codePoint, cluster, previous)) {
      cluster += codePoint;
      previous = codePoint;
      viramaOpen = isVirama(codePoint);
      continue;
    }

    segments.push(cluster);
    cluster = codePoint;
    previous = codePoint;
    viramaOpen = isVirama(codePoint);
  }

  if (cluster !== '') segments.push(cluster);

  return segments;
}

/** Split text into user-perceived characters. */
export function segmentGraphemes(input: string): string[] {
  const segmenter = getSegmenter();
  if (!segmenter) return segmentWithoutIntl(input);

  return Array.from(segmenter.segment(input), (part) => part.segment);
}

/** Number of grapheme clusters in `input`. */
export function countGraphemes(input: string): number {
  return segmentGraphemes(input).length;
}

/**
 * Count the graphemes an editorial write path will persist.
 *
 * The excerpt and summary schemas trim before they validate, so measuring the
 * raw textarea value makes the client stricter than the server: a pasted
 * paragraph with a trailing newline is one character shorter than it looks.
 * Keeping the trim in one named helper is what stops the next field from
 * re-deriving the rule and drifting from the schema.
 */
export function countPersistedGraphemes(input: string): number {
  return countGraphemes(input.trim());
}

function normalizeLimit(maxGraphemes: number): number {
  if (maxGraphemes === Number.POSITIVE_INFINITY) return Number.POSITIVE_INFINITY;
  if (!Number.isFinite(maxGraphemes) || maxGraphemes <= 0) return 0;
  return Math.floor(maxGraphemes);
}

/**
 * Truncate prose to a UTF-16 code-unit budget without splitting a grapheme.
 *
 * The caller's budget is a code-unit cap (a SERP description, a fixed OG
 * card), not a grapheme count. Cutting by grapheme alone let 155 family emoji
 * occupy 1,705 code units, which is not the contract those limits describe.
 * This walks whole clusters until the next one would exceed the cap, then
 * prefers the last space in the prefix so the result does not end mid-word.
 * One oversized cluster is allowed when the cap is smaller than that cluster,
 * because returning nothing would be worse and splitting it is not an option.
 */
export function truncateAtWordBoundary(input: string, maxCodeUnits: number): string {
  if (input.length <= maxCodeUnits) return input;
  if (maxCodeUnits <= 0) return '…';

  let cut = '';
  const append = (segment: string): boolean => {
    if (cut.length > 0 && cut.length + segment.length > maxCodeUnits) return false;
    cut += segment;
    return cut.length < maxCodeUnits;
  };

  const segmenter = getSegmenter();
  if (segmenter) {
    for (const part of segmenter.segment(input)) {
      if (!append(part.segment)) break;
    }
  } else {
    for (const segment of segmentWithoutIntl(input)) {
      if (!append(segment)) break;
    }
  }

  const lastSpace = cut.lastIndexOf(' ');
  const clipped = lastSpace > cut.length * 0.6 ? cut.slice(0, lastSpace) : cut;
  return `${clipped.replace(/[,;:.\s]+$/, '')}…`;
}

/** Whether `input` fits within a grapheme limit. */
export function isWithinGraphemeLimit(input: string, maxGraphemes: number): boolean {
  const limit = normalizeLimit(maxGraphemes);
  if (limit === Number.POSITIVE_INFINITY) return true;
  // A grapheme can never be shorter than one UTF-16 code unit, so this is a
  // free accept for short values and an early exit for hostile long ones.
  if (input.length <= limit) return true;

  const segmenter = getSegmenter();
  if (!segmenter) return segmentWithoutIntl(input).length <= limit;

  let count = 0;
  for (const _segment of segmenter.segment(input)) {
    count += 1;
    if (count > limit) return false;
  }
  return true;
}
