// @vitest-environment node

import fc from 'fast-check';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  countGraphemes,
  countPersistedGraphemes,
  isWithinGraphemeLimit,
  segmentGraphemes,
  segmentGraphemesFallback,
  truncateAtWordBoundary,
} from '../graphemes';

const FAMILY = '👨‍👩‍👧‍👦';
const WAVE_SKIN_TONE = '👋🏽';
const US_FLAG = '🇺🇸';
const KEYCAP_ONE = '1️⃣';
const RAINBOW_FLAG = '🏳️‍🌈';
const HANGUL_SYLLABLE = '\u1100\u1161';
const HANGUL_L_EXTENDED = '\uA960\u1161';
const HANGUL_V_EXTENDED = '\u1100\uD7B0';
const HANGUL_T_EXTENDED = '\u1100\u1161\uD7CB';
const HANGUL_L_L = '\u1100\u1100';
const HANGUL_L_LV = '\u1100\uAC00';
const HANGUL_L_LVT = '\u1100\uAC01';
const HANGUL_LV_V = '\uAC00\u1161';
const HANGUL_LV_T = '\uAC00\u11A8';
const HANGUL_V_V = '\u1161\u1161';
const HANGUL_V_T = '\u1161\u11A8';
const HANGUL_LVT_T = '\uAC01\u11A8';
const HANGUL_T_T = '\u11A8\u11A8';
const DEVANAGARI_CONJUNCT = '\u0915\u094D\u0937';
const DEVANAGARI_ZWJ_CONJUNCT = '\u0915\u094D\u200D\u0937';
const DEVANAGARI_NUKTA_CONJUNCT = '\u0915\u094D\u093C\u0937';
const DEVANAGARI_VIRAMA = '\u0915\u094D';
const DEVANAGARI_VIRAMA_LATIN = '\u0915\u094Da';
const DEVANAGARI_ZWJ_EMOJI = '\u0915\u094D\u200D👨';
const LONE_ZWJ_EMOJI = '\u200D👨';
const ARABIC_PREPEND = '\u0600\u0661';
const ENGLAND_TAG_FLAG = '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}';
// ZWNJ is Extend (GB9), so it joins the letter before it. Persian writes
// "می‌خواهم" with one, and `\p{M}` does not contain it.
const PERSIAN_ZWNJ = 'a\u200Cb';
// SpacingMark (GB9a) reaches beyond `\p{Mc}`: Thai SARA AM is an Lo that
// attaches to the consonant before it, so "ทำ" is one grapheme, not two.
const THAI_AM = '\u0E17\u0E33';
const HALFWIDTH_KANA = '\uFF76\uFF9E';
// U+09BE is Mc *and* Other_Grapheme_Extend: Extend, not SpacingMark. It is the
// case that separates the two halves of the classification.
const BENGALI_EXTEND_MARK = 'a\u09BE';
// ...and it stops short of the Myanmar vowel signs Unicode keeps separate.
const MYANMAR_VOWEL = '\u1000\u102B';
// GB4/GB5: a control character is never a base. These used to swallow the
// mark that followed them.
const CONTROL_MARK = '\u0001\u0301';
const DEL_VARIATION_SELECTOR = '\u007F\uFE0F';
const CRLF_MARK = '\r\n\u0301';
// GB9c needs a consonant to the left of the linker; at the start of the text
// the virama stands alone.
const LEADING_VIRAMA = '\u094D\u0915';
// A joiner with a non-pictograph behind it: the ZWJ joins, the emoji does not.
const ZWJ_AFTER_LATIN = 'a\u200D\u{1F468}';
// ZWNJ is Extend, so it stays in the cluster, but it ends the conjunct: the
// following consonant is its own grapheme.
const ZWNJ_CONJUNCT = '\u0915\u094D\u200C\u0937';
// GB9c's left side is Consonant [InCB=Extend InCB=Linker]* Linker. A ZWNJ or a
// spacing mark between the consonant and the linker clears the consonant, so
// the following consonant does not join.
const ZWNJ_BEFORE_LINKER = '\u0915\u200C\u094D\u0937';
const SPACING_MARK_BEFORE_LINKER = '\u0915\u093E\u094D\u0937';
// ...while `InCB=Extend` continues it: an emoji modifier and a second linker
// both sit between the linker and the consonant that joins.
const EMOJI_MODIFIER_CONJUNCT = '\u0915\u094D\u{1F3FB}\u0937';
const DOUBLE_LINKER_CONJUNCT = '\u0915\u094D\u094D\u0937';
// GB9b plus GB12: the prepend joins the flag's first indicator and the second
// indicator still completes the pair.
const PREPEND_FLAG = '\u0600\u{1F1E9}\u{1F1EA}';
// `InCB=Linker` is not "every virama": Myanmar ASAT (U+103A) is Extend only, so
// the ordinary word `မြန်မာ` keeps the four graphemes ICU reports.
const BURMESE_WORD = '\u1019\u103C\u1014\u103A\u1019\u102C';
// `InCB=Consonant` is not "every letter of the script": Devanagari digits and
// independent vowels do not take a conjunct.
const VIRAMA_DIGIT = '\u0915\u094D\u0967';
const VIRAMA_VOWEL = '\u0915\u094D\u0905';
// The Thai and Lao killers end the word; they are not linkers.
const THAI_KILLER = '\u0E01\u0E3A\u0E01';
// ...but Myanmar VIRAMA (U+1039) is one.
const MYANMAR_CONJUNCT = '\u1000\u1039\u1000';
// Regional indicators pair only when adjacent: a linker between them breaks the
// pair, and a third indicator starts its own cluster.
const RI_LINKER_RI = '\u{1F1F8}\u094D\u{1F1F8}';
const THREE_INDICATORS = '\u{1F1FA}\u{1F1F8}\u{1F1E9}';
// U+11A3A is a linker in Unicode 18, not a prepend; the old table joined it to
// the character after it.
const FORMER_PREPEND = '\u{11A3A}a';
// GCB=Control includes reserved default-ignorables that no general category
// covers.
const RESERVED_CONTROL_MARK = '\uFFF0\u0301';

const samples = [
  ['', []],
  ['abc', ['a', 'b', 'c']],
  ['e\u0301', ['e\u0301']],
  [WAVE_SKIN_TONE, [WAVE_SKIN_TONE]],
  [FAMILY, [FAMILY]],
  [US_FLAG, [US_FLAG]],
  [KEYCAP_ONE, [KEYCAP_ONE]],
  [RAINBOW_FLAG, [RAINBOW_FLAG]],
  [HANGUL_SYLLABLE, [HANGUL_SYLLABLE]],
  [HANGUL_L_EXTENDED, [HANGUL_L_EXTENDED]],
  [HANGUL_V_EXTENDED, [HANGUL_V_EXTENDED]],
  [HANGUL_T_EXTENDED, [HANGUL_T_EXTENDED]],
  [HANGUL_L_L, [HANGUL_L_L]],
  [HANGUL_L_LV, [HANGUL_L_LV]],
  [HANGUL_L_LVT, [HANGUL_L_LVT]],
  [HANGUL_LV_V, [HANGUL_LV_V]],
  [HANGUL_LV_T, [HANGUL_LV_T]],
  [HANGUL_V_V, [HANGUL_V_V]],
  [HANGUL_V_T, [HANGUL_V_T]],
  [HANGUL_LVT_T, [HANGUL_LVT_T]],
  [HANGUL_T_T, [HANGUL_T_T]],
  [DEVANAGARI_CONJUNCT, [DEVANAGARI_CONJUNCT]],
  [DEVANAGARI_ZWJ_CONJUNCT, [DEVANAGARI_ZWJ_CONJUNCT]],
  [DEVANAGARI_NUKTA_CONJUNCT, [DEVANAGARI_NUKTA_CONJUNCT]],
  [DEVANAGARI_VIRAMA, [DEVANAGARI_VIRAMA]],
  [DEVANAGARI_VIRAMA_LATIN, ['\u0915\u094D', 'a']],
  [DEVANAGARI_ZWJ_EMOJI, [`${DEVANAGARI_VIRAMA}\u200D`, '👨']],
  [LONE_ZWJ_EMOJI, ['\u200D', '👨']],
  [ARABIC_PREPEND, [ARABIC_PREPEND]],
  [ENGLAND_TAG_FLAG, [ENGLAND_TAG_FLAG]],
  ['\r\n', ['\r\n']],
  [`a${WAVE_SKIN_TONE}b`, ['a', WAVE_SKIN_TONE, 'b']],
  [PERSIAN_ZWNJ, ['a\u200C', 'b']],
  [THAI_AM, [THAI_AM]],
  [HALFWIDTH_KANA, [HALFWIDTH_KANA]],
  [BENGALI_EXTEND_MARK, [BENGALI_EXTEND_MARK]],
  [MYANMAR_VOWEL, ['\u1000', '\u102B']],
  [CONTROL_MARK, ['\u0001', '\u0301']],
  [DEL_VARIATION_SELECTOR, ['\u007F', '\uFE0F']],
  [CRLF_MARK, ['\r\n', '\u0301']],
  [LEADING_VIRAMA, ['\u094D', '\u0915']],
  [PREPEND_FLAG, [PREPEND_FLAG]],
  [ZWJ_AFTER_LATIN, ['a\u200D', '\u{1F468}']],
  [ZWNJ_CONJUNCT, ['\u0915\u094D\u200C', '\u0937']],
  [BURMESE_WORD, ['\u1019\u103C', '\u1014\u103A', '\u1019', '\u102C']],
  [VIRAMA_DIGIT, ['\u0915\u094D', '\u0967']],
  [VIRAMA_VOWEL, ['\u0915\u094D', '\u0905']],
  [THAI_KILLER, ['\u0E01\u0E3A', '\u0E01']],
  [MYANMAR_CONJUNCT, [MYANMAR_CONJUNCT]],
  [RI_LINKER_RI, ['\u{1F1F8}\u094D', '\u{1F1F8}']],
  [THREE_INDICATORS, ['\u{1F1FA}\u{1F1F8}', '\u{1F1E9}']],
  [FORMER_PREPEND, ['\u{11A3A}', 'a']],
  [RESERVED_CONTROL_MARK, ['\uFFF0', '\u0301']],
  [ZWNJ_BEFORE_LINKER, ['\u0915\u200C\u094D', '\u0937']],
  [SPACING_MARK_BEFORE_LINKER, ['\u0915\u093E\u094D', '\u0937']],
  [EMOJI_MODIFIER_CONJUNCT, [EMOJI_MODIFIER_CONJUNCT]],
  [DOUBLE_LINKER_CONJUNCT, [DOUBLE_LINKER_CONJUNCT]],
] as const;

/**
 * Code points spanning every class the fallback classifies: bases, controls,
 * Extend, SpacingMark, emoji modifiers, regional indicators, tags, Hangul jamo,
 * viramas, prepends and the halfwidth katakana sound marks.
 */
const INVARIANT_POOL = [
  'a',
  ' ',
  '\n',
  '\r',
  '\t',
  '\u0001',
  '\u007F',
  '\u0301',
  '\u200D',
  '\u200C',
  '\uFE0F',
  '\u20E3',
  '\u{1F3FB}',
  '\u{1F1FA}',
  '\u{1F1F8}',
  '\u{1F468}',
  '\u{1F469}',
  '\u{1F467}',
  '\u{1F466}',
  '\u{1F3F4}',
  '\u{E0067}',
  '\u{E007F}',
  '\u1100',
  '\u1161',
  '\u11A8',
  '\u0915',
  '\u094D',
  '\u0937',
  '\u0E01',
  '\u0E33',
  '\u0E3A',
  '\u0600',
  '\u0627',
  '\u102B',
  '\uFF76',
  '\uFF9E',
  '\u2764',
];

const generatedText = fc
  .array(fc.constantFrom(...INVARIANT_POOL), { maxLength: 16 })
  .map((parts) => parts.join(''));

type GraphemeApi = {
  segmentGraphemes: typeof segmentGraphemes;
  countGraphemes: typeof countGraphemes;
  isWithinGraphemeLimit: typeof isWithinGraphemeLimit;
  truncateAtWordBoundary: typeof truncateAtWordBoundary;
};

/**
 * The properties every implementation must hold regardless of which one runs:
 * nothing is lost, no segment is empty, the counted total agrees with the
 * segmented list, the limit check agrees with the count (the fast path in
 * `isWithinGraphemeLimit` is exactly the kind of shortcut that can disagree),
 * and truncation only ever removes whole clusters from the end.
 */
function expectSegmentInvariants(api: GraphemeApi, input: string): void {
  const segments = api.segmentGraphemes(input);

  expect(segments.join('')).toBe(input);
  expect(segments.every((segment) => segment.length > 0)).toBe(true);
  expect(api.countGraphemes(input)).toBe(segments.length);

  const limits = [0, 1, 2, segments.length - 1, segments.length, segments.length + 1];
  for (const limit of limits) {
    if (limit < 0) continue;
    expect(api.isWithinGraphemeLimit(input, limit)).toBe(segments.length <= limit);
  }

  const truncated = api.truncateAtWordBoundary(input, Math.min(input.length, 8));
  const body = truncated.endsWith('…') ? truncated.slice(0, -1) : truncated;
  expect(input.startsWith(body)).toBe(true);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('grapheme segmentation', () => {
  it.each(samples)('segments %j into the expected clusters', (input, expected) => {
    expect(segmentGraphemes(input)).toEqual(expected);
    expect(countGraphemes(input)).toBe(expected.length);
  });

  it('counts a ZWJ family as one even though its UTF-16 length is 11', () => {
    expect(FAMILY.length).toBe(11);
    expect(countGraphemes(FAMILY)).toBe(1);
  });

  it('measures the trimmed text an editorial schema persists', () => {
    expect(countPersistedGraphemes(`  ${FAMILY}  `)).toBe(1);
    expect(countPersistedGraphemes('\n\t')).toBe(0);
  });

  it('truncates prose at a word boundary without splitting a grapheme', () => {
    expect(truncateAtWordBoundary('abc', 5)).toBe('abc');
    expect(truncateAtWordBoundary('word '.repeat(80), 100)).toMatch(/…$/);
    expect(truncateAtWordBoundary('word '.repeat(80), 100)).not.toMatch(/wor…$/);
    expect(truncateAtWordBoundary(`a${FAMILY}b`, 2)).toBe('a…');
    expect(truncateAtWordBoundary(FAMILY, 1)).toBe(`${FAMILY}…`);
    expect(truncateAtWordBoundary(`${US_FLAG}${KEYCAP_ONE}`, 4)).toBe(`${US_FLAG}…`);
    expect(truncateAtWordBoundary('abc', 0)).toBe('…');
  });

  it('bounds the code-unit budget instead of letting emoji exceed it', () => {
    const result = truncateAtWordBoundary(FAMILY.repeat(200), 155);
    expect(result.length).toBeLessThanOrEqual(156);
    expect(result.startsWith(FAMILY)).toBe(true);
    expect(result.endsWith('…')).toBe(true);
  });

  it('keeps its invariants for generated text', () => {
    fc.assert(
      fc.property(generatedText, (input) => {
        expectSegmentInvariants(
          { segmentGraphemes, countGraphemes, isWithinGraphemeLimit, truncateAtWordBoundary },
          input
        );
      }),
      { numRuns: 150 }
    );
  });

  it('normalizes grapheme limits without surprising callers', () => {
    expect(isWithinGraphemeLimit('', 0)).toBe(true);
    expect(isWithinGraphemeLimit('a', 0)).toBe(false);
    expect(isWithinGraphemeLimit(FAMILY, 1)).toBe(true);
    expect(isWithinGraphemeLimit('abc', Number.POSITIVE_INFINITY)).toBe(true);
    expect(isWithinGraphemeLimit('abc', Number.NaN)).toBe(false);
    expect(isWithinGraphemeLimit('a'.repeat(100_000), 400)).toBe(false);
    expect(isWithinGraphemeLimit(HANGUL_SYLLABLE, 1)).toBe(true);
  });
});

describe('grapheme fallback', () => {
  it('segments every documented sample without Intl.Segmenter', () => {
    expect(segmentGraphemesFallback('a')).toEqual(['a']);
    for (const [input, expected] of samples) {
      expect(segmentGraphemesFallback(input)).toEqual(expected);
    }
  });

  it('keeps the GB9c form the shipping segmenters implement', () => {
    // Unicode 18.0 relaxed GB9c to `Linker InCB=Extend* × Consonant`, so its
    // GraphemeBreakTest expects `\u094D` to join `\u0915`. No shipping
    // `Intl.Segmenter` implements that yet; these ten cases are where the
    // relaxed rule and ICU disagree. The fallback keeps ICU's form so a client
    // without a segmenter counts what the server validates. If ICU adopts the
    // relaxed rule these counts change, and so should the fallback.
    const gb9c = [
      '\u094D\u0915',
      '\u094D\u0308\u0915',
      '\u1CF5\u0915',
      '\u1CF5\u0308\u0915',
      'a\u094D\u0924',
      '?\u094D\u0924',
      '\u1B05\u1B44\u1B33\u1B03',
      '\u1CF5\u0995',
      '\u1CF6\u09AA',
      '\u{11A3A}\u{11A0B}',
    ];

    for (const input of gb9c) {
      expect(segmentGraphemesFallback(input).length).toBe(2);
      expect(segmentGraphemesFallback(input).length).toBe(segmentGraphemes(input).length);
    }
  });

  it('never loses text for generated input without Intl.Segmenter', () => {
    fc.assert(
      fc.property(generatedText, (input) => {
        const segments = segmentGraphemesFallback(input);
        expect(segments.join('')).toBe(input);
        expect(segments.every((segment) => segment.length > 0)).toBe(true);
      }),
      { numRuns: 150 }
    );
  });

  it('dispatches to the fallback when Intl.Segmenter is unavailable', async () => {
    vi.stubGlobal('Intl', { ...globalThis.Intl, Segmenter: undefined });
    // The segmenter is resolved once per module instance, so a fresh import is
    // what makes the stub take effect; without it this test only re-ran the
    // cached real segmenter and passed either way.
    vi.resetModules();
    const fallback = await import('../graphemes');

    expect(fallback.segmentGraphemes(FAMILY)).toEqual([FAMILY]);
    expect(fallback.countGraphemes(FAMILY)).toBe(1);
    expect(fallback.truncateAtWordBoundary(`a${FAMILY}b`, 2)).toBe('a…');
    expect(fallback.truncateAtWordBoundary(FAMILY, 20)).toBe(FAMILY);
    expect(fallback.isWithinGraphemeLimit(FAMILY, 1)).toBe(true);
    expect(fallback.isWithinGraphemeLimit('abc', 2)).toBe(false);
  });

  it('falls back when Intl is absent entirely', async () => {
    vi.stubGlobal('Intl', undefined);
    vi.resetModules();
    const fallback = await import('../graphemes');

    expect(fallback.countGraphemes('abc')).toBe(3);
  });

  it('falls back when the runtime segmenter constructor throws', async () => {
    class ThrowingSegmenter {
      constructor() {
        throw new Error('segmenter unavailable');
      }
    }

    vi.stubGlobal('Intl', { ...globalThis.Intl, Segmenter: ThrowingSegmenter });
    vi.resetModules();
    const fallback = await import('../graphemes');

    expect(fallback.segmentGraphemes(FAMILY)).toEqual([FAMILY]);
    expect(fallback.segmentGraphemes('क् ')).toEqual(['क्', ' ']);
    expect(fallback.segmentGraphemes('a\u200D ')).toEqual(['a\u200D', ' ']);
    expect(fallback.segmentGraphemes('a\u200Db')).toEqual(['a\u200D', 'b']);
    expect(fallback.countGraphemes(`${WAVE_SKIN_TONE}${US_FLAG}`)).toBe(2);
  });
});
