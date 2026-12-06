/**
 * Count, segment, and truncate by Unicode grapheme cluster.
 *
 * Editorial limits must measure what a reader sees, not UTF-16 code units:
 * `'👨‍👩‍👧‍👦'.length` is 11, but the family is one grapheme. A `maxLength`
 * or `value.length` check can therefore cut a skin-tone modifier, a flag, or a
 * ZWJ sequence in half and still report the wrong remaining count.
 *
 * `Intl.Segmenter` with `granularity: 'grapheme'` implements UAX #29 and is
 * the primary path. The fallback applies the rules by property from Unicode
 * 18.0 — `Extend`, `SpacingMark`, `Prepend`, `Control`, regional indicators,
 * Hangul jamo, extended pictographs and the `InCB` pair for conjuncts — so it
 * covers control clusters, CRLF, keycaps, tag and ZWJ sequences, flags,
 * Hangul and Indic conjuncts without a script list. Compared with ICU on every
 * code point through U+1FFFF it differs only where the two Unicode versions
 * disagree: ICU joins private-use code points that Unicode gives no property
 * (U+F870..), and it does not yet know the 37 code points Unicode 18 added to
 * `Extend` or the consonants U+11B0A/U+11DF1 that Unicode 18 added to `InCB`.
 * It also does not know the Vedic linkers U+1CF5/U+1CF6 or the Zanabazar
 * Square linker U+11A3A, but those are GCB=Other, so a break precedes them and
 * their Linker status never changes these boundaries. Where they disagree
 * this module follows 18.0,
 * except for GB9c: it keeps the context-sensitive rule the shipping segmenters
 * implement instead of the relaxed form Unicode 18 defines, and the ten
 * conformance cases that separate them are pinned against the vendored 18.0
 * GraphemeBreakTest. Treat a runtime without `Intl.Segmenter` as a
 * compatibility fallback, not as the desired measurement.
 *
 * The Unicode tables and property predicates live in `graphemes-properties.ts`;
 * this module owns the segmentation algorithm and the public API.
 *
 * Keep this module pure: it is shared by client counters and server schema
 * refinements, so it must not read the DOM, React, or environment variables.
 */

import {
  hangulType,
  isConsonant,
  isControl,
  isEmojiModifier,
  isExtend,
  isExtendedPictographic,
  isIncbExtend,
  isLinker,
  isPrepend,
  isRegionalIndicator,
  isSpacingMark,
  ZERO_WIDTH_JOINER,
} from './graphemes-properties';

/** The small part of `Intl.Segmenter` this module needs. */
type GraphemeSegment = { segment: string; index: number };
type GraphemeSegmenter = {
  segment(input: string): Iterable<GraphemeSegment>;
};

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

/**
 * GB12/GB13: regional indicators pair in twos, and only when they are
 * adjacent.
 *
 * Counting the run at the *end* of the cluster is what keeps the pairing
 * intact after a prepend — an Arabic number sign plus a flag joins GB9b to the
 * flag's first indicator, and the second indicator still completes the pair —
 * while refusing to pair across anything else. Counting every indicator in the
 * cluster instead let a flag re-pair across a virama or an emoji modifier, so
 * `\u{1F1F8}` + a virama + `\u{1F1F8}` came out as one cluster.
 */
function joinsRegionalIndicator(codePoint: string, cluster: string): boolean {
  if (!isRegionalIndicator(codePoint)) return false;

  const points = Array.from(cluster);
  let run = 0;
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if (!isRegionalIndicator(points[index] as string)) break;
    run += 1;
  }

  return run % 2 === 1;
}

function endsWithJoinerAfterPictographic(cluster: string): boolean {
  const points = Array.from(cluster);
  // The last point is the joiner. Walk back over extenders (emoji variation
  // selectors and combining marks) to find the pictograph it belongs to.
  for (let index = points.length - 2; index >= 0; index -= 1) {
    const point = points[index] as string;
    if (isExtendedPictographic(point)) return true;
    if (isExtend(point) || isEmojiModifier(point)) continue;
    return false;
  }
  return false;
}

function extendsCluster(codePoint: string, cluster: string, previous: string): boolean {
  if (isPrepend(previous)) return true;
  if (extendsHangul(previous, codePoint)) return true;

  if (isExtend(codePoint) || isSpacingMark(codePoint) || isEmojiModifier(codePoint)) {
    return true;
  }

  // A ZWJ joins the next code point to the cluster. Appending the joiner
  // itself is what makes the next iteration see `cluster.endsWith(ZWJ)`.
  if (codePoint === ZERO_WIDTH_JOINER) return true;
  // ZWJ joins a pictograph, not arbitrary following text. Without both checks
  // a stray joiner made the following space part of the same cluster, and a
  // virama + ZWJ before an emoji looked like an emoji sequence.
  if (cluster.endsWith(ZERO_WIDTH_JOINER)) {
    return isExtendedPictographic(codePoint) && endsWithJoinerAfterPictographic(cluster);
  }

  return joinsRegionalIndicator(codePoint, cluster);
}

/**
 * Best-effort UAX #29 subset used only when `Intl.Segmenter` is unavailable.
 *
 * Exported so the conformance suite exercises the algorithm directly;
 * `segmentGraphemes` dispatches here when the runtime has no segmenter. The
 * code point iterator matters: `for...of` walks code points, so an emoji
 * outside the BMP arrives as one string rather than two surrogate halves.
 */
export function segmentGraphemesFallback(input: string): string[] {
  const segments: string[] = [];
  let cluster = '';
  let previous = '';
  // GB9c's left side, carried instead of rescanned: a consonant, then only
  // `InCB=Extend` or a linker, then the consonant that joins. ZWNJ is not
  // `InCB=Extend`, so it ends the conjunct even though it stays in the cluster;
  // a spacing mark before the linker clears the consonant and does the same.
  let afterConsonant = false;
  let afterLinker = false;

  const append = (codePoint: string): void => {
    // GB9c's left context is the current cluster. Starting a new one must
    // clear it: a linker such as U+1CF5 is GCB=Other, so a break precedes it,
    // and the consonant before that break cannot license a conjunct after it.
    // Without this reset `क्` + U+1CF5 + `क` came out as two clusters where ICU
    // and the context-sensitive rule report three.
    if (cluster === '') {
      afterConsonant = false;
      afterLinker = false;
    }

    cluster += codePoint;
    previous = codePoint;

    if (isLinker(codePoint)) {
      afterLinker = true;
    } else if (isIncbExtend(codePoint)) {
      // The conjunct may continue across it; both flags keep their value.
    } else if (isConsonant(codePoint)) {
      afterConsonant = true;
      afterLinker = false;
    } else {
      afterConsonant = false;
      afterLinker = false;
    }
  };

  for (const codePoint of input) {
    if (cluster === '') {
      append(codePoint);
      continue;
    }

    // GB3: CR × LF is one cluster. GB4/GB5: a control or line break is never a
    // base, so it ends the previous cluster and starts its own — a combining
    // mark after a control is a separate grapheme, not part of it. This runs
    // before the conjunct check on purpose: that check attaches marks without
    // looking at what it is attaching to, which made `\u0001` + a vowel sign a
    // single cluster and left DEL carrying a variation selector.
    if (previous === '\r' && codePoint === '\n') {
      append(codePoint);
      continue;
    }
    if (isControl(codePoint) || isControl(previous)) {
      segments.push(cluster);
      cluster = '';
      append(codePoint);
      continue;
    }

    // GB9c in the context-sensitive form current ICU implements:
    // Consonant [InCB=Extend InCB=Linker]* Linker [InCB=Extend InCB=Linker]*
    // × Consonant. Unicode 18.0 relaxed it to `Linker InCB=Extend* × Consonant`,
    // which no shipping `Intl.Segmenter` implements yet; following the relaxed
    // rule would make a runtime without a segmenter disagree with the server
    // validating the same text, so `afterConsonant` stays required. Both sides
    // are `InCB=Consonant`, which is not a script test — that also matched
    // Devanagari digits and independent vowels.
    if (afterConsonant && afterLinker && isConsonant(codePoint)) {
      append(codePoint);
      continue;
    }

    if (extendsCluster(codePoint, cluster, previous)) {
      append(codePoint);
      continue;
    }

    segments.push(cluster);
    cluster = '';
    append(codePoint);
  }

  if (cluster !== '') segments.push(cluster);

  return segments;
}

/** Split text into user-perceived characters. */
export function segmentGraphemes(input: string): string[] {
  const segmenter = getSegmenter();
  if (!segmenter) return segmentGraphemesFallback(input);

  return Array.from(segmenter.segment(input), (part) => part.segment);
}

/** Number of grapheme clusters in `input`. */
export function countGraphemes(input: string): number {
  // Every ASCII code point is its own grapheme except CRLF (GB3). Editorial
  // bodies are overwhelmingly ASCII, and this keeps a 100k-character bulletin
  // from paying three full `Intl.Segmenter` passes on every keystroke.
  if (/^[\u0020-\u007E\t\n\r]*$/.test(input)) {
    return input.length - (input.match(/\r\n/g)?.length ?? 0);
  }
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
    for (const segment of segmentGraphemesFallback(input)) {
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
  if (!segmenter) return segmentGraphemesFallback(input).length <= limit;

  let count = 0;
  for (const _segment of segmenter.segment(input)) {
    count += 1;
    if (count > limit) return false;
  }
  return true;
}
