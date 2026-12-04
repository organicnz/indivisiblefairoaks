// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { segmentGraphemes, segmentGraphemesFallback } from '../graphemes';
import { graphemeCodePointClassifiers } from '../graphemes-properties';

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
 *
 * A fourth compares every one of the 1,114,112 code points with the property
 * snapshot generated from GraphemeBreakProperty and DerivedCoreProperties
 * (`scripts/generate-grapheme-classes.mjs`). The annotations only reach the 87
 * code points the official cases exercise; the snapshot reaches every table
 * entry, including the Unicode 18 additions and the reserved control ranges no
 * conformance case can contain.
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

type ClassName =
  | 'control'
  | 'prepend'
  | 'extend'
  | 'spacingMark'
  | 'incbConsonant'
  | 'incbLinker'
  | 'incbExtend';

type ClassSnapshot = {
  version: string;
  generator: string;
  sources: { name: string; url: string; sha256: string }[];
  classes: Record<ClassName, [string, string][]>;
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

const FIXTURE_URL = new URL('./fixtures/GraphemeBreakTest-18.0.0.txt', import.meta.url);
const fixtureSource = await Bun.file(FIXTURE_URL).text();
const fixtureCases = parseFixture(fixtureSource);

const SNAPSHOT_URL = new URL('./fixtures/grapheme-classes-18.0.0.json', import.meta.url);
const SNAPSHOT_SHA256 = '72f59572c7ed4136a77e441aefe0568f70e6375c425188a0d500de50bbba343c';
const classSnapshot = (await Bun.file(SNAPSHOT_URL).json()) as ClassSnapshot;

const CLASS_PREDICATES: Record<ClassName, (value: string) => boolean> = {
  control: graphemeCodePointClassifiers.isControl,
  prepend: graphemeCodePointClassifiers.isPrepend,
  extend: (value) =>
    graphemeCodePointClassifiers.isExtend(value) ||
    graphemeCodePointClassifiers.isEmojiModifier(value),
  spacingMark: graphemeCodePointClassifiers.isSpacingMark,
  incbConsonant: graphemeCodePointClassifiers.isConsonant,
  incbLinker: graphemeCodePointClassifiers.isLinker,
  incbExtend: graphemeCodePointClassifiers.isIncbExtend,
};

const CLASS_NAMES = Object.keys(CLASS_PREDICATES) as ClassName[];

function sameBoundaries(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((cluster, index) => cluster === right[index]);
}

describe('Unicode 18.0 grapheme conformance', () => {
  it('vendors the official fixture unmodified', async () => {
    const bytes = await Bun.file(FIXTURE_URL).arrayBuffer();

    expect(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')).toBe(
      'b0cf047ee94485bbdc846de2b902f5f8a815f6b674f9d04223cddadd91c9df31'
    );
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
    // context to the one after it: this is three clusters, as ICU reports.
    for (const linker of [0x1cf5, 0x1cf6, 0x11a3a]) {
      const text = `\u0915\u094d${String.fromCodePoint(linker)}\u0915`;
      const expected = ['\u0915\u094d', String.fromCodePoint(linker), '\u0915'];

      expect(segmentGraphemesFallback(text), `U+${linker.toString(16)}`).toEqual(expected);
      expect(segmentGraphemes(text), `U+${linker.toString(16)}`).toEqual(expected);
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

describe('unicode property snapshot', () => {
  it('classifies every code point as Unicode 18 does', async () => {
    const bytes = await Bun.file(SNAPSHOT_URL).arrayBuffer();

    expect(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')).toBe(SNAPSHOT_SHA256);
    expect(classSnapshot.version).toBe('18.0.0');
    expect(classSnapshot.sources.map((source) => source.name)).toEqual([
      'GraphemeBreakProperty.txt',
      'DerivedCoreProperties.txt',
    ]);
    expect(Object.keys(classSnapshot.classes).sort()).toEqual([...CLASS_NAMES].sort());

    // One bit per class, so 1.1 million comparisons are a typed-array lookup
    // rather than a range scan per code point.
    const expected = new Uint8Array(0x110000);

    for (const [index, name] of CLASS_NAMES.entries()) {
      for (const [start, end] of classSnapshot.classes[name]) {
        const last = Number.parseInt(end, 16);
        if (last >= expected.length)
          throw new Error(`${name} range ${start}..${end} is not Unicode`);

        for (let codePoint = Number.parseInt(start, 16); codePoint <= last; codePoint += 1) {
          expected[codePoint] = (expected[codePoint] ?? 0) | (1 << index);
        }
      }
    }

    const mismatches: string[] = [];
    let mismatchCount = 0;

    for (let codePoint = 0; codePoint <= 0x10ffff; codePoint += 1) {
      const value = String.fromCodePoint(codePoint);
      const flags = expected[codePoint] ?? 0;

      for (const [index, name] of CLASS_NAMES.entries()) {
        const actual = CLASS_PREDICATES[name](value);
        const wanted = (flags & (1 << index)) !== 0;

        if (actual !== wanted) {
          mismatchCount += 1;
          if (mismatches.length < 20) {
            mismatches.push(
              `U+${codePoint.toString(16).toUpperCase()}: ${name} is ${actual}, expected ${wanted}`
            );
          }
        }
      }
    }

    expect(mismatches).toEqual([]);
    expect(mismatchCount).toBe(0);
  });
});
