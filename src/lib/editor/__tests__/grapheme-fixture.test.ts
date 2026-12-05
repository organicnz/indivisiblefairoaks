// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { parseFixture, parseTokenClass } from './grapheme-fixture';

const SAMPLE = [
  '# a comment line is skipped',
  '÷ 0061 × 0308 ÷ # ÷ [0.2] LATIN SMALL LETTER A (XX) × [9.0] COMBINING DIAERESIS (Extend_ConjunctExtender) ÷ [0.3]',
  '÷ 0915 ÷ # ÷ [0.2] DEVANAGARI LETTER KA (LinkingConsonant) ÷ [0.3]',
].join('\n');

describe('grapheme fixture parser', () => {
  it('reads boundaries, text, code points and annotations', () => {
    const cases = parseFixture(SAMPLE);

    expect(cases).toHaveLength(2);
    expect(cases[0]).toEqual({
      line: 2,
      text: 'a\u0308',
      expected: ['a\u0308'],
      codePoints: [0x61, 0x308],
      annotations: ['XX', 'Extend_ConjunctExtender'],
    });
    expect(cases[1]?.expected).toEqual(['\u0915']);
    expect(cases[1]?.annotations).toEqual(['LinkingConsonant']);
  });

  it('names a data line that has no annotation comment', () => {
    expect(() => parseFixture('÷ 0061 ÷')).toThrow('fixture line 1 has no annotation comment');
  });

  it('refuses a line whose annotations do not match its code points', () => {
    expect(() =>
      parseFixture('÷ 0061 × 0308 ÷ # ÷ [0.2] LATIN SMALL LETTER A (XX) ÷ [0.3]')
    ).toThrow('fixture annotation count 1 does not match 2 code points');
  });

  it('parses positive, negated and GCB-less class tokens', () => {
    expect(parseTokenClass('Extend_ConjunctExtender')).toEqual({
      gcb: 'Extend',
      incb: 'Extend',
      negatedIncb: [],
    });
    // `mExtend` negates the GCB class, which the guard reads from the positive
    // token; only an InCB negation lands in `negatedIncb`.
    expect(parseTokenClass('ConjunctLinkermExtend')).toEqual({
      gcb: 'XX',
      incb: 'Linker',
      negatedIncb: [],
    });
    expect(parseTokenClass('ConjunctLinkermConjunctExtender')).toEqual({
      gcb: 'XX',
      incb: 'Linker',
      negatedIncb: ['Extend'],
    });
    expect(parseTokenClass('LinkingConsonant')).toEqual({
      gcb: 'XX',
      incb: 'Consonant',
      negatedIncb: [],
    });
    expect(parseTokenClass('SpacingMark')).toEqual({
      gcb: 'SpacingMark',
      incb: null,
      negatedIncb: [],
    });
  });
});
