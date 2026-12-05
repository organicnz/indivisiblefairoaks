/**
 * Parser for the official `GraphemeBreakTest` format.
 *
 * The boundary and annotation suites treat the parsed fixture as the oracle,
 * so the parser has its own grammar test (`grapheme-fixture.test.ts`) rather
 * than being diagnosed from inside the largest suite in the module.
 *
 * A data line is `÷ cp × cp ÷ ... # comment`, where `÷` starts or ends a
 * cluster and `×` joins two code points. The comment names each code point's
 * class in order, inside the last parentheses of each boundary-delimited
 * segment.
 */

type FixtureCase = {
  line: number;
  text: string;
  expected: string[];
  codePoints: number[];
  annotations: string[];
};

export function parseFixture(source: string): FixtureCase[] {
  const cases: FixtureCase[] = [];
  const lines = source.split('\n');

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined || !line.startsWith('÷')) continue;

    const hash = line.indexOf('#');
    if (hash < 0) throw new Error(`fixture line ${index + 1} has no annotation comment`);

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
 * on, and the suite's counts fail if that stops being true.
 *
 * Only InCB negations reach `negatedIncb`; GCB negations do not. `mExtend`
 * negates the GCB class and is part of the expression, but it is not recorded,
 * because a code point has exactly one GCB class and the positive token
 * already names it.
 */
export function parseTokenClass(annotation: string): TokenClass {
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
