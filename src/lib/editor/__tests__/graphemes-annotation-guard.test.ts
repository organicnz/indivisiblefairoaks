// @vitest-environment node

import { describe, expect, it } from 'vitest';
import { GRAPHEME_CLASSES } from '../grapheme-classes';
import { parseTokenClass } from './grapheme-fixture';
import { fixtureCases } from './grapheme-oracle';

/**
 * The official cases cannot separate every table: `Extend` and `SpacingMark`
 * join a cluster identically, so moving a code point between them changes no
 * boundary. This guard compares the module's per-code-point classification
 * with the class the fixture states for every code point it exercises.
 */

describe('grapheme annotation guard', () => {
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
      Consonant: GRAPHEME_CLASSES.incbConsonant.accepts,
      Linker: GRAPHEME_CLASSES.incbLinker.accepts,
      Extend: GRAPHEME_CLASSES.incbExtend.accepts,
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

      const expectsControl = (GRAPHEME_CLASSES.control.values as readonly string[]).includes(
        parsed.gcb
      );
      if (expectsControl) counts.control += 1;
      if (parsed.gcb === 'Prepend') counts.prepend += 1;
      if (parsed.gcb === 'Extend') counts.extend += 1;
      if (parsed.gcb === 'SpacingMark') counts.spacingMark += 1;

      expectClass('Control', GRAPHEME_CLASSES.control.accepts(character), expectsControl);
      expectClass('Prepend', GRAPHEME_CLASSES.prepend.accepts(character), parsed.gcb === 'Prepend');
      expectClass('Extend', GRAPHEME_CLASSES.extend.accepts(character), parsed.gcb === 'Extend');
      expectClass(
        'SpacingMark',
        GRAPHEME_CLASSES.spacingMark.accepts(character),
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
