// @vitest-environment node

/**
 * Unicode 18.0 UAX #29 conformance, against the official `GraphemeBreakTest`
 * vendored in `./fixtures` (see the README there for source and checksum).
 *
 * Both `Intl.Segmenter` and the fallback must produce identical boundaries on
 * every case, and both pass 843 of 853: the ten exceptions in
 * `GB9C_RELAXATION` are Unicode 18's relaxed GB9c, which shipping ICU does not
 * implement. The fallback follows ICU on purpose — a client without a
 * segmenter must measure what the server measures. The annotation and snapshot
 * guards live in their own suites.
 */

import { describe, expect, it } from 'vitest';
import { segmentGraphemes, segmentGraphemesFallback } from '../graphemes';
import { FIXTURE_SHA256, FIXTURE_URL, loadFixture } from './grapheme-oracle';

const { source: fixtureSource, cases: fixtureCases } = await loadFixture();

type Exception = {
  line: number;
  points: readonly number[];
  name: string;
};

function sameBoundaries(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((cluster, index) => cluster === right[index]);
}

/**
 * The only official cases where the fallback deliberately differs from the
 * Unicode 18.0 expectation: all ten are the relaxed GB9c join. Line numbers
 * refer to the vendored file, and `points` proves the line still holds the case
 * named here.
 */
const GB9C_RELAXATION: readonly Exception[] = [
  { line: 179, points: [0x094d, 0x0915], name: 'leading Devanagari virama × KA' },
  { line: 180, points: [0x094d, 0x0308, 0x0915], name: 'leading virama + diaeresis × KA' },
  { line: 659, points: [0x1cf5, 0x0915], name: 'Vedic jihvamuliya × KA' },
  { line: 660, points: [0x1cf5, 0x0308, 0x0915], name: 'Vedic jihvamuliya + diaeresis × KA' },
  { line: 859, points: [0x0061, 0x094d, 0x0924], name: 'Latin a + virama, no consonant before it' },
  {
    line: 860,
    points: [0x003f, 0x094d, 0x0924],
    name: 'question mark + virama, no consonant before it',
  },
  {
    line: 871,
    points: [0x1b05, 0x1b44, 0x1b33, 0x1b03],
    name: 'Balinese AKARA + adeg adeg + HA + sign surang',
  },
  { line: 875, points: [0x1cf5, 0x0995], name: 'Vedic jihvamuliya × Bengali KA' },
  { line: 876, points: [0x1cf6, 0x09aa], name: 'Vedic upadhmaniya × Bengali PA' },
  {
    line: 879,
    points: [0x11a3a, 0x11a0b],
    name: 'Zanabazar Square cluster-initial RA × consonant',
  },
];

describe('Unicode 18.0 grapheme conformance', () => {
  it('vendors the official fixture unmodified', async () => {
    const bytes = await Bun.file(FIXTURE_URL).arrayBuffer();

    expect(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')).toBe(FIXTURE_SHA256);
    expect(fixtureSource).toContain('# GraphemeBreakTest-18.0.0.txt');
    expect(fixtureCases).toHaveLength(853);
    expect(fixtureCases.every((testCase) => testCase.text === testCase.expected.join(''))).toBe(
      true
    );
  });

  it('joins the Unicode 18 Extend code points the engine data predates', () => {
    // `\p{Grapheme_Extend}` does not know these 37 code points yet, while
    // GraphemeBreakProperty lists them as Extend. ICU does not join them
    // either, which is why no official case covers them.
    for (const codePoint of [0x05c8, 0x1aec, 0x1d127, 0x10ecb]) {
      const text = `a${String.fromCodePoint(codePoint)}`;

      expect(segmentGraphemesFallback(text), `U+${codePoint.toString(16)}`).toEqual([text]);
    }
  });

  it('does not carry a conjunct across a cluster break', () => {
    // U+1CF5, U+1CF6 and U+11A3A are InCB=Linker but GCB=Other, so a break
    // precedes them. The consonant before that break must not supply GB9c
    // context to the one after it: this is three clusters, as ICU reports
    // today. Only the fallback is asserted, so an ICU that adopts the relaxed
    // GB9c rule changes the ten listed exceptions, not this contract.
    for (const linker of [0x1cf5, 0x1cf6, 0x11a3a]) {
      const text = `\u0915\u094d${String.fromCodePoint(linker)}\u0915`;
      const expected = ['\u0915\u094d', String.fromCodePoint(linker), '\u0915'];

      expect(segmentGraphemesFallback(text), `U+${linker.toString(16)}`).toEqual(expected);
    }
  });

  it('keeps the named exceptions pointing at the cases they describe', () => {
    expect(GB9C_RELAXATION).toHaveLength(10);

    const byLine = new Map(fixtureCases.map((testCase) => [testCase.line, testCase]));

    for (const exception of GB9C_RELAXATION) {
      const fixtureCase = byLine.get(exception.line);
      if (!fixtureCase) throw new Error(`no fixture case at line ${exception.line}`);

      expect(fixtureCase.codePoints, exception.name).toEqual(exception.points);
    }
  });

  it('matches the official boundaries on both paths, except the ten GB9c cases', () => {
    expect(typeof Intl.Segmenter).toBe('function');

    const exceptions = new Set(GB9C_RELAXATION.map((exception) => exception.line));
    const mismatches: string[] = [];
    let intlPass = 0;
    let fallbackPass = 0;

    for (const fixtureCase of fixtureCases) {
      const intl = segmentGraphemes(fixtureCase.text);
      const fallback = segmentGraphemesFallback(fixtureCase.text);
      const context = `fixture line ${fixtureCase.line}`;

      if (!sameBoundaries(fallback, intl)) {
        mismatches.push(
          `${context}: Intl ${JSON.stringify(intl)} vs fallback ${JSON.stringify(fallback)}`
        );
      }

      const isException = exceptions.has(fixtureCase.line);
      const intlMatches = sameBoundaries(intl, fixtureCase.expected);
      const fallbackMatches = sameBoundaries(fallback, fixtureCase.expected);

      if (intlMatches) intlPass += 1;
      if (fallbackMatches) fallbackPass += 1;

      if (intlMatches === isException) {
        mismatches.push(
          `${context}: Intl ${intlMatches ? 'passed' : 'failed'} a ${
            isException ? 'named exception' : 'regular case'
          }`
        );
      }
      if (fallbackMatches === isException) {
        mismatches.push(
          `${context}: fallback ${fallbackMatches ? 'passed' : 'failed'} a ${
            isException ? 'named exception' : 'regular case'
          }`
        );
      }
    }

    expect(mismatches).toEqual([]);
    expect(intlPass).toBe(843);
    expect(fallbackPass).toBe(843);
  });
});
