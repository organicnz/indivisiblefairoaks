// @vitest-environment node

import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  countGraphemes,
  countPersistedGraphemes,
  isWithinGraphemeLimit,
  segmentGraphemes,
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
] as const;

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
  it('uses the documented subset when Intl.Segmenter is unavailable', async () => {
    vi.stubGlobal('Intl', { ...globalThis.Intl, Segmenter: undefined });
    const fallback = await import('../graphemes');

    expect(fallback.segmentGraphemes('a')).toEqual(['a']);
    for (const [input, expected] of samples) {
      expect(fallback.segmentGraphemes(input)).toEqual(expected);
    }
    expect(fallback.truncateAtWordBoundary(`a${FAMILY}b`, 2)).toBe('a…');
    expect(fallback.truncateAtWordBoundary(FAMILY, 20)).toBe(FAMILY);
    expect(fallback.isWithinGraphemeLimit(FAMILY, 1)).toBe(true);
    expect(fallback.isWithinGraphemeLimit('abc', 2)).toBe(false);
  });

  it('falls back when Intl is absent entirely', async () => {
    vi.stubGlobal('Intl', undefined);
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
    const fallback = await import('../graphemes');

    expect(fallback.segmentGraphemes(FAMILY)).toEqual([FAMILY]);
    expect(fallback.segmentGraphemes('क् ')).toEqual(['क्', ' ']);
    expect(fallback.segmentGraphemes('a\u200D ')).toEqual(['a\u200D', ' ']);
    expect(fallback.segmentGraphemes('a\u200Db')).toEqual(['a\u200D', 'b']);
    expect(fallback.countGraphemes(`${WAVE_SKIN_TONE}${US_FLAG}`)).toBe(2);
  });
});
