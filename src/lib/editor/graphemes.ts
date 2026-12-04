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
 * (U+F870..), and it does not yet know the Vedic linkers U+1CF5/U+1CF6, the
 * Zanabazar Square linker U+11A3A, the 37 code points Unicode 18 added to
 * `Extend`, or the consonants U+11B0A/U+11DF1 that Unicode 18 added to `InCB`.
 * Where they disagree this module follows 18.0,
 * except for GB9c: it keeps the context-sensitive rule the shipping segmenters
 * implement instead of the relaxed form Unicode 18 defines, and the ten
 * conformance cases that separate them are pinned against the vendored 18.0
 * GraphemeBreakTest. Treat a runtime without `Intl.Segmenter` as a
 * compatibility fallback, not as the desired measurement.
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
const ZERO_WIDTH_NON_JOINER = '\u200C';
/**
 * UAX #29 `Extend` (GB9): the cluster continues across it.
 *
 * This is the property the rule is defined from, not `\p{M}`. The difference
 * is real in both directions. ZWNJ, the halfwidth katakana sound marks
 * (U+FF9E/U+FF9F), the tag characters and the Mc code points Unicode lists as
 * `Other_Grapheme_Extend` are Extend but are not marks; every Mc that is not
 * `Other_Grapheme_Extend` is SpacingMark instead. Using `\p{M}` therefore
 * both missed Persian ZWNJ joins and joined Burmese vowel signs Unicode keeps
 * apart.
 */
const EXTEND = /\p{Grapheme_Extend}/u;

/**
 * GCB=Extend code points that the engine's `\p{Grapheme_Extend}` data predates.
 *
 * Unicode 18.0 assigns all 37 to Extend (and DerivedCoreProperties gives them
 * `InCB=Extend`), but the runtime's regex does not know them yet. Without this
 * list the fallback broke `a` + U+05C8 apart where Unicode 18 joins it, and a
 * full-range comparison against GraphemeBreakProperty found exactly these 74
 * flag differences — two per code point — and nothing else.
 */
const EXTEND_RESERVED: ReadonlyArray<readonly [number, number]> = [
  [0x05c8, 0x05c9],
  [0x0b53, 0x0b54],
  [0x1ade, 0x1adf],
  [0x1aec, 0x1af0],
  [0x10ecb, 0x10ecf],
  [0x10ef0, 0x10ef9],
  [0x11df0, 0x11df0],
  [0x1d127, 0x1d128],
  [0x1d250, 0x1d252],
  [0x1d25b, 0x1d25c],
  [0x1d25f, 0x1d25f],
  [0x1d280, 0x1d281],
];
/** The `\p{Mc}` half of UAX #29 `SpacingMark`; see the corrections below. */
const SPACING_MARK = /\p{Mc}/u;
/**
 * UAX #29 `Control` (GB4/GB5): Cc, Cf, Zl and Zp, plus the reserved
 * default-ignorables in `CONTROL_RESERVED`.
 */
const CONTROL = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const EMOJI_MODIFIER = /[\u{1F3FB}-\u{1F3FF}]/u;
const REGIONAL_INDICATOR = /[\u{1F1E6}-\u{1F1FF}]/u;
const EXTENDED_PICTOGRAPHIC = /\p{Extended_Pictographic}/u;

/**
 * GCB=Control also covers reserved default-ignorable ranges that no general
 * category does — they are `Cn`: U+2065, U+FFF0..U+FFF8, and two blocks of
 * unassigned tag and ideographic-description characters. GraphemeBreakProperty
 * lists them as Control, so a mark after one is a separate grapheme.
 */
const CONTROL_RESERVED: ReadonlyArray<readonly [number, number]> = [
  [0x2065, 0x2065],
  [0xfff0, 0xfff8],
  [0xe0000, 0xe0000],
  [0xe0002, 0xe001f],
  [0xe0080, 0xe00ff],
  [0xe01f0, 0xe0fff],
];

/**
 * UAX #29 `Prepend` (GB9b), the 15 ranges in GraphemeBreakProperty 18.0.
 *
 * Refreshed from that file rather than from `Prepended_Concatenation_Mark`:
 * the two properties are not the same set. U+0D4E, U+111C2..U+111C3, U+113D1,
 * U+1193F, U+11941, U+11A84..U+11A89, U+11D46 and U+11F02 are `Prepend`
 * without being prepended concatenation marks, and U+11A3A is a linker, not a
 * prepend. Deriving the list from PropList dropped those fourteen joins and
 * kept the wrong one.
 */
const PREPENDS: ReadonlyArray<readonly [number, number]> = [
  [0x0600, 0x0605],
  [0x06dd, 0x06dd],
  [0x070f, 0x070f],
  [0x0890, 0x0891],
  [0x08e2, 0x08e2],
  [0x0d4e, 0x0d4e],
  [0x110bd, 0x110bd],
  [0x110cd, 0x110cd],
  [0x111c2, 0x111c3],
  [0x113d1, 0x113d1],
  [0x1193f, 0x1193f],
  [0x11941, 0x11941],
  [0x11a84, 0x11a89],
  [0x11d46, 0x11d46],
  [0x11f02, 0x11f02],
];

/**
 * `InCB=Linker` (Unicode 18.0): the marks that open a conjunct under GB9c.
 *
 * Deliberately not "every virama": Myanmar ASAT (U+103A) and the Thai and Lao
 * killers are `Extend` only, and treating them as linkers joined ordinary
 * Burmese words such as `မြန်မာ` into fewer graphemes than the runtime
 * segmenter reports.
 */
const INCB_LINKERS = new Set([
  0x094d, 0x09cd, 0x0acd, 0x0b4d, 0x0c4d, 0x0d4d, 0x1039, 0x17d2, 0x1a60, 0x1b44, 0x1bab, 0x1cf5,
  0x1cf6, 0xa9c0, 0xaaf6, 0x10a3f, 0x11133, 0x113d0, 0x1193e, 0x11a3a, 0x11a47, 0x11a99, 0x11f42,
]);

/**
 * `InCB=Consonant` (Unicode 18.0), the two sides of GB9c.
 *
 * A script test is not a substitute for the property: `\p{Script=Devanagari}`
 * also matches the digits and the independent vowels, so `क्` + `१` and
 * `क्` + `अ` joined when the runtime segmenter reports two graphemes. These are
 * the 78 ranges DerivedCoreProperties.txt lists for the property.
 */
const INCB_CONSONANTS: ReadonlyArray<readonly [number, number]> = [
  [0x0915, 0x0939],
  [0x0958, 0x095f],
  [0x0978, 0x097f],
  [0x0995, 0x09a8],
  [0x09aa, 0x09b0],
  [0x09b2, 0x09b2],
  [0x09b6, 0x09b9],
  [0x09dc, 0x09dd],
  [0x09df, 0x09df],
  [0x09f0, 0x09f1],
  [0x0a95, 0x0aa8],
  [0x0aaa, 0x0ab0],
  [0x0ab2, 0x0ab3],
  [0x0ab5, 0x0ab9],
  [0x0af9, 0x0af9],
  [0x0b15, 0x0b28],
  [0x0b2a, 0x0b30],
  [0x0b32, 0x0b33],
  [0x0b35, 0x0b39],
  [0x0b5c, 0x0b5d],
  [0x0b5f, 0x0b5f],
  [0x0b71, 0x0b71],
  [0x0c15, 0x0c28],
  [0x0c2a, 0x0c39],
  [0x0c58, 0x0c5a],
  [0x0d15, 0x0d3a],
  [0x1000, 0x102a],
  [0x103f, 0x103f],
  [0x1050, 0x1055],
  [0x105a, 0x105d],
  [0x1061, 0x1061],
  [0x1065, 0x1066],
  [0x106e, 0x1070],
  [0x1075, 0x1081],
  [0x108e, 0x108e],
  [0x1780, 0x17b3],
  [0x1a20, 0x1a54],
  [0x1b0b, 0x1b0c],
  [0x1b13, 0x1b33],
  [0x1b45, 0x1b4c],
  [0x1b83, 0x1ba0],
  [0x1bae, 0x1baf],
  [0x1bbb, 0x1bbd],
  [0xa989, 0xa98b],
  [0xa98f, 0xa9b2],
  [0xa9e0, 0xa9e4],
  [0xa9e7, 0xa9ef],
  [0xa9fa, 0xa9fe],
  [0xaa60, 0xaa6f],
  [0xaa71, 0xaa73],
  [0xaa7a, 0xaa7a],
  [0xaa7e, 0xaa7f],
  [0xaae0, 0xaaea],
  [0xabc0, 0xabda],
  [0x10a00, 0x10a00],
  [0x10a10, 0x10a13],
  [0x10a15, 0x10a17],
  [0x10a19, 0x10a35],
  [0x11103, 0x11126],
  [0x11144, 0x11144],
  [0x11147, 0x11147],
  [0x11380, 0x11389],
  [0x1138b, 0x1138b],
  [0x1138e, 0x1138e],
  [0x11390, 0x113b5],
  [0x11900, 0x11906],
  [0x11909, 0x11909],
  [0x1190c, 0x11913],
  [0x11915, 0x11916],
  [0x11918, 0x1192f],
  [0x11a00, 0x11a00],
  [0x11a0b, 0x11a32],
  [0x11a50, 0x11a50],
  [0x11a5c, 0x11a83],
  [0x11b0a, 0x11b0a],
  [0x11df1, 0x11df1],
  [0x11f04, 0x11f10],
  [0x11f12, 0x11f33],
];

/**
 * The Mc code points whose `Grapheme_Cluster_Break` is `Other`, not
 * `SpacingMark` (GraphemeBreakProperty.txt, Unicode 18.0). Every entry belongs
 * to Myanmar, Tai Tham or Ahom, where the vowel sign is a separate grapheme:
 * `က` + U+102B is two clusters. Treating the whole of `\p{Mc}` as SpacingMark
 * undercounted Burmese text by one grapheme per sign.
 */
const MC_NOT_SPACING_MARK: ReadonlyArray<readonly [number, number]> = [
  [0x102b, 0x102c],
  [0x1038, 0x1038],
  [0x1062, 0x1064],
  [0x1067, 0x106d],
  [0x1083, 0x1083],
  [0x1087, 0x108c],
  [0x108f, 0x108f],
  [0x109a, 0x109c],
  [0x1a61, 0x1a61],
  [0x1a63, 0x1a64],
  [0xaa7b, 0xaa7b],
  [0xaa7d, 0xaa7d],
  [0x11720, 0x11721],
];

/**
 * SpacingMark code points outside `\p{Mc}`. Thai SARA AM and Lao vowel sign
 * AM are `Lo`, and both attach to the preceding cluster: `ทำ` is one grapheme,
 * not two.
 */
const SPACING_MARK_LETTERS = new Set([0x0e33, 0x0eb3]);

/**
 * UAX #29 `SpacingMark` (GB9a), exactly.
 *
 * `\p{Mc}` plus the two AM letters, minus the `Other_Grapheme_Extend` code
 * points (which are Extend, and GB9 already covers them) and the ranges above.
 * Against GraphemeBreakProperty.txt (Unicode 18.0) this reproduces the
 * SpacingMark set with no missing and no extra code point.
 */
function isSpacingMark(value: string): boolean {
  const codePoint = value.codePointAt(0) as number;

  return (
    (SPACING_MARK.test(value) || SPACING_MARK_LETTERS.has(codePoint)) &&
    !isExtend(value) &&
    !MC_NOT_SPACING_MARK.some(([start, end]) => codePoint >= start && codePoint <= end)
  );
}

/**
 * GCB=Extend (GB9), the class a cluster continues across: `\p{Grapheme_Extend}`
 * plus the Unicode 18 code points the runtime's property data predates
 * (`EXTEND_RESERVED`).
 */
function isExtend(value: string): boolean {
  if (EXTEND.test(value)) return true;

  const codePoint = value.codePointAt(0) as number;

  return EXTEND_RESERVED.some(([start, end]) => codePoint >= start && codePoint <= end);
}

/**
 * The emoji modifiers, U+1F3FB..U+1F3FF. They are GCB=Extend but not
 * `\p{Grapheme_Extend}`, so GB9 joins them only through this predicate; the
 * conformance guard treats the two as one class.
 */
function isEmojiModifier(value: string): boolean {
  return EMOJI_MODIFIER.test(value);
}

/**
 * A control or line/paragraph separator.
 *
 * ZWJ, ZWNJ and the prepends are all `Cf`, but each is claimed by a different
 * rule — ZWJ by GB11, ZWNJ by GB9, a prepend by GB9b — so none is a control.
 */
function isControl(value: string): boolean {
  // GCB=Control is Cc, Cf, Zl and Zp *minus* every code point another rule
  // already claims: ZWNJ, ZWJ, the prepends, and everything `Extend`. The tag
  // characters are the ones that matter here — they are `Cf`, they are also
  // `Extend`, and a control-first test split a tag flag into its emoji, its
  // tag characters and its closing tag.
  if (value === ZERO_WIDTH_JOINER || value === ZERO_WIDTH_NON_JOINER) return false;
  if (isPrepend(value)) return false;
  if (isExtend(value)) return false;

  const codePoint = value.codePointAt(0) as number;

  return (
    CONTROL.test(value) ||
    CONTROL_RESERVED.some(([start, end]) => codePoint >= start && codePoint <= end)
  );
}

function isConsonant(value: string): boolean {
  const codePoint = value.codePointAt(0) as number;

  return INCB_CONSONANTS.some(([start, end]) => codePoint >= start && codePoint <= end);
}

function isLinker(value: string): boolean {
  return INCB_LINKERS.has(value.codePointAt(0) as number);
}

/**
 * `InCB=Extend`, the only class GB9c lets sit between a consonant, its linker
 * and the consonant that joins.
 *
 * It is not `Grapheme_Extend`: ZWNJ is Extend but ends the conjunct, while the
 * emoji modifiers and ZWJ continue it and are not `Grapheme_Extend`.
 */
function isIncbExtend(value: string): boolean {
  if (isLinker(value) || value === ZERO_WIDTH_NON_JOINER) return false;

  return value === ZERO_WIDTH_JOINER || EMOJI_MODIFIER.test(value) || isExtend(value);
}

function isPrepend(value: string): boolean {
  const codePoint = value.codePointAt(0) as number;

  return PREPENDS.some(([start, end]) => codePoint >= start && codePoint <= end);
}

/**
 * The fallback's per-code-point classification, exposed for the Unicode
 * conformance suite in `__tests__/graphemes-conformance.test.ts`.
 *
 * `Extend` and `SpacingMark` join a cluster identically here, so the official
 * `GraphemeBreakTest` annotations cannot tell them apart through segmentation
 * alone. The suite compares every predicate with the class the fixture states
 * for each code point it exercises, so a table edit fails even when none of the
 * 853 cases distinguishes it. Production code calls the helpers directly;
 * nothing else imports this object.
 */
export const graphemeCodePointClassifiers = {
  isExtend,
  isEmojiModifier,
  isSpacingMark,
  isPrepend,
  isControl,
  isConsonant,
  isLinker,
  isIncbExtend,
} as const;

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
  if (!REGIONAL_INDICATOR.test(codePoint)) return false;

  const points = Array.from(cluster);
  let run = 0;
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if (!REGIONAL_INDICATOR.test(points[index] as string)) break;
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
    if (EXTENDED_PICTOGRAPHIC.test(point)) return true;
    if (isExtend(point) || EMOJI_MODIFIER.test(point)) continue;
    return false;
  }
  return false;
}

function extendsCluster(codePoint: string, cluster: string, previous: string): boolean {
  if (isPrepend(previous)) return true;
  if (extendsHangul(previous, codePoint)) return true;

  if (isExtend(codePoint) || isSpacingMark(codePoint) || EMOJI_MODIFIER.test(codePoint)) {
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
