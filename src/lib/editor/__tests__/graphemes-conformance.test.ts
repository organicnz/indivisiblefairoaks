// @vitest-environment node

import { describe, expect, it } from 'vitest';
import {
  graphemeCodePointClassifiers,
  segmentGraphemes,
  segmentGraphemesFallback,
} from '../graphemes';

/**
 * Unicode 18.0 UAX #29 conformance, against the official `GraphemeBreakTest`
 * vendored in `./fixtures` (see the README there for source and checksum).
 *
 * Two contracts are measured:
 *
 * 1. `Intl.Segmenter` and the fallback produce identical cluster boundaries on
 *    every case — not merely the same count. A runtime without a segmenter has
 *    to measure what the server validating the same text measures.
 * 2. Both pass 843 of the 853 cases. Unicode 18.0 relaxed GB9c to
 *    `Linker InCB=Extend* × Consonant`, and the ten cases that depend on the
 *    relaxation are listed in `GB9C_RELAXATION`. Shipping ICU still implements
 *    the pre-18 context-sensitive form, so the fallback follows ICU on purpose:
 *    passing 853/853 would make a client without a segmenter disagree with the
 *    server. When ICU adopts the relaxed rule, that list empties and the
 *    expectations move to 853/853.
 *
 * A third test checks the module's per-code-point classification against the
 * fixture's annotations. It exists because the boundary cases cannot separate
 * every table: `Extend` and `SpacingMark` join identically here, so moving a
 * code point between them would not change a single cluster.
 */

type FixtureCase = {
  line: number;
  text: string;
  expected: string[];
  codePoints: number[];
  annotations: string[];
};

type Exception = {
  line: number;
  points: readonly number[];
  name: string;
};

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
    name: 'Balinese A + adeg adeg + KA + vowel sign',
  },
  { line: 875, points: [0x1cf5, 0x0995], name: 'Vedic jihvamuliya × Bengali KA' },
  { line: 876, points: [0x1cf6, 0x09aa], name: 'Vedic upadhmaniya × Bengali PA' },
  {
    line: 879,
    points: [0x11a3a, 0x11a0b],
    name: 'Zanabazar Square cluster-initial RA × consonant',
  },
];

function parseFixture(source: string): FixtureCase[] {
  const cases: FixtureCase[] = [];
  const lines = source.split('\n');

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined || !line.startsWith('÷')) continue;

    const hash = line.indexOf('#');
    const tokens = line.slice(0, hash).trim().split(/\s+/);
    const codePoints: number[] = [];
    const expected: string[] = [];
    let text = '';
    let cluster = '';

    for (const token of tokens) {
      if (token === '÷') {
        if (cluster !== '') {
          expected.push(cluster);
          cluster = '';
        }
        continue;
      }
      if (token === '×') continue;

      const codePoint = Number.parseInt(token, 16);
      const character = String.fromCodePoint(codePoint);
      codePoints.push(codePoint);
      text += character;
      cluster += character;
    }

    cases.push({
      line: index + 1,
      text,
      expected,
      codePoints,
      annotations: parseAnnotations(line.slice(hash + 1), codePoints.length),
    });
  }

  return cases;
}

/**
 * The comment after `#` names each code point's class, in order, inside the
 * last parentheses of each boundary-delimited segment:
 *
 *   ÷ [1.0] DEVANAGARI LETTER KA (LinkingConsonant) × [9.0] ... (Extend) ÷ [2.0]
 */
function parseAnnotations(comment: string, count: number): string[] {
  const annotations: string[] = [];

  for (const segment of comment.split(/[÷×]/).slice(1)) {
    const match = segment.match(/\(([^()]*)\)\s*$/);
    if (match?.[1] !== undefined) annotations.push(match[1]);
  }

  if (annotations.length !== count) {
    throw new Error(
      `fixture annotation count ${annotations.length} does not match ${count} code points`
    );
  }

  return annotations;
}

const fixtureSource = await Bun.file(
  new URL('./fixtures/GraphemeBreakTest-18.0.0.txt', import.meta.url)
).text();
const fixtureCases = parseFixture(fixtureSource);

function sameBoundaries(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((cluster, index) => cluster === right[index]);
}

describe('Unicode 18.0 grapheme conformance', () => {
  it('vendors the official fixture unmodified', () => {
    expect(fixtureSource).toContain('# GraphemeBreakTest-18.0.0.txt');
    expect(fixtureCases).toHaveLength(853);
    expect(fixtureCases.every((testCase) => testCase.text === testCase.expected.join(''))).toBe(
      true
    );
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

const GCB_TOKENS = [
  'Control',
  'CR',
  'LF',
  'Prepend',
  'Extend',
  'SpacingMark',
  'L',
  'V',
  'T',
  'LV',
  'LVT',
  'RI',
  'ZWJ',
  'XX',
] as const;

const INCB_TOKENS = {
  LinkingConsonant: 'Consonant',
  ConjunctLinker: 'Linker',
  ConjunctExtender: 'Extend',
} as const;

type IncbValue = (typeof INCB_TOKENS)[keyof typeof INCB_TOKENS];

type TokenClass = {
  gcb: (typeof GCB_TOKENS)[number];
  incb: IncbValue | null;
  negatedIncb: IncbValue[];
};

/**
 * The fixture writes each code point's class as an expression: `_` joins
 * positives and `m` negates, so `Extend_ConjunctExtender` is Extend and
 * InCB=Extend, while `ConjunctLinkermExtend` is InCB=Linker but not Extend.
 * A token that names no GCB value is `Other` (`XX`); every code point carrying
 * one was checked against GraphemeBreakProperty before this parser was relied
 * on, and the assertion below would fail if that stopped being true.
 */
function parseTokenClass(annotation: string): TokenClass {
  const positive = new Set<string>();
  const negative = new Set<string>();

  for (const clause of annotation.split('_')) {
    const [head, ...rest] = clause.split('m');
    if (head !== undefined) positive.add(head);
    for (const item of rest) negative.add(item);
  }

  const incbValue = (token: string): IncbValue | undefined =>
    INCB_TOKENS[token as keyof typeof INCB_TOKENS];

  const gcb = GCB_TOKENS.find((token) => positive.has(token)) ?? 'XX';
  const incb = [...positive].map(incbValue).find((value) => value !== undefined) ?? null;
  const negatedIncb = [...negative]
    .map(incbValue)
    .filter((value): value is IncbValue => value !== undefined);

  return { gcb, incb, negatedIncb };
}

describe('grapheme table conformance', () => {
  it('classifies every code point the fixture exercises as the fixture says', () => {
    const annotationByCodePoint = new Map<number, string>();

    for (const fixtureCase of fixtureCases) {
      fixtureCase.codePoints.forEach((codePoint, index) => {
        const annotation = fixtureCase.annotations[index];
        if (annotation !== undefined && !annotationByCodePoint.has(codePoint)) {
          annotationByCodePoint.set(codePoint, annotation);
        }
      });
    }

    // Pinned so a parser regression cannot pass by finding nothing: the 18.0
    // file exercises 87 distinct code points across the classes below.
    expect(annotationByCodePoint.size).toBe(87);

    const predicates = {
      Consonant: graphemeCodePointClassifiers.isConsonant,
      Linker: graphemeCodePointClassifiers.isLinker,
      Extend: graphemeCodePointClassifiers.isIncbExtend,
    } as const;

    const mismatches: string[] = [];
    const counts = { control: 0, prepend: 0, extend: 0, spacingMark: 0, incb: 0 };

    for (const [codePoint, annotation] of annotationByCodePoint) {
      const character = String.fromCodePoint(codePoint);
      const parsed = parseTokenClass(annotation);
      const context = `U+${codePoint.toString(16).toUpperCase()} (${annotation})`;
      const expectClass = (name: string, actual: boolean, expected: boolean): void => {
        if (actual !== expected) {
          mismatches.push(`${context}: ${name} is ${actual}, expected ${expected}`);
        }
      };

      const isControl = parsed.gcb === 'Control' || parsed.gcb === 'CR' || parsed.gcb === 'LF';
      if (isControl) counts.control += 1;
      if (parsed.gcb === 'Prepend') counts.prepend += 1;
      if (parsed.gcb === 'Extend') counts.extend += 1;
      if (parsed.gcb === 'SpacingMark') counts.spacingMark += 1;

      expectClass('Control', graphemeCodePointClassifiers.isControl(character), isControl);
      expectClass(
        'Prepend',
        graphemeCodePointClassifiers.isPrepend(character),
        parsed.gcb === 'Prepend'
      );
      // The fixture's `Extend` is GCB=Extend, which includes the emoji
      // modifiers; `\p{Grapheme_Extend}` does not, so the module joins those
      // through a second predicate and the guard asserts the union.
      expectClass(
        'Extend',
        graphemeCodePointClassifiers.isExtend(character) ||
          graphemeCodePointClassifiers.isEmojiModifier(character),
        parsed.gcb === 'Extend'
      );
      expectClass(
        'SpacingMark',
        graphemeCodePointClassifiers.isSpacingMark(character),
        parsed.gcb === 'SpacingMark'
      );

      if (parsed.incb) {
        counts.incb += 1;
        for (const name of ['Consonant', 'Linker', 'Extend'] as const) {
          expectClass(`InCB=${name}`, predicates[name](character), name === parsed.incb);
        }
      }
      for (const name of parsed.negatedIncb) {
        expectClass(`InCB=${name}`, predicates[name](character), false);
      }
    }

    expect(mismatches).toEqual([]);

    // Every table the fixture can reach is exercised. A zero would mean the
    // annotation grammar stopped matching and the guard went quiet.
    expect(counts).toEqual({ control: 3, prepend: 2, extend: 19, spacingMark: 2, incb: 52 });
  });
});
