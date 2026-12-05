// @vitest-environment node

/**
 * The official cases cannot separate every table: `Extend` and `SpacingMark`
 * join a cluster identically, so moving a code point between them changes no
 * boundary. This guard compares the module's per-code-point classification
 * with the class the fixture states for every code point it exercises.
 */

import { describe, expect, it } from 'vitest';
import { GRAPHEME_CLASSES } from '../grapheme-classes';
import { parseTokenClass } from './grapheme-fixture';
import { loadFixture } from './grapheme-oracle';

const { cases: fixtureCases } = await loadFixture();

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

    // The fixture's GCB token names the class through the shared mapping, so
    // a class whose values change moves this expectation with it.
    const matches = (
      className: keyof typeof GRAPHEME_CLASSES,
      gcb: string | undefined
    ): boolean => {
      const values: readonly string[] = GRAPHEME_CLASSES[className].values;

      return values.some((value) => value === gcb);
    };

    // The InCB annotation names a class, and the shared map already says which
    // entry holds it; no second wiring here to get out of step.
    const incbPredicates = new Map<string, (value: string) => boolean>();
    for (const definition of Object.values(GRAPHEME_CLASSES)) {
      if (definition.source !== 'InCB') continue;

      for (const name of definition.values) incbPredicates.set(name, definition.accepts);
    }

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
      const expectIncb = (name: string, expected: boolean): void => {
        const predicate = incbPredicates.get(name);
        if (!predicate) throw new Error(`no InCB predicate for ${name}`);

        expectClass(`InCB=${name}`, predicate(character), expected);
      };

      const expectsControl = matches('control', parsed.gcb);
      const expectsPrepend = matches('prepend', parsed.gcb);
      const expectsExtend = matches('extend', parsed.gcb);
      const expectsSpacingMark = matches('spacingMark', parsed.gcb);

      if (expectsControl) counts.control += 1;
      if (expectsPrepend) counts.prepend += 1;
      if (expectsExtend) counts.extend += 1;
      if (expectsSpacingMark) counts.spacingMark += 1;

      expectClass('Control', GRAPHEME_CLASSES.control.accepts(character), expectsControl);
      expectClass('Prepend', GRAPHEME_CLASSES.prepend.accepts(character), expectsPrepend);
      expectClass('Extend', GRAPHEME_CLASSES.extend.accepts(character), expectsExtend);
      expectClass(
        'SpacingMark',
        GRAPHEME_CLASSES.spacingMark.accepts(character),
        expectsSpacingMark
      );

      if (parsed.incb) {
        counts.incb += 1;
        for (const name of ['Consonant', 'Linker', 'Extend'] as const) {
          expectIncb(name, name === parsed.incb);
        }
      }
      for (const name of parsed.negatedIncb) expectIncb(name, false);
    }

    expect(mismatches).toEqual([]);

    // Every table the fixture can reach is exercised. A zero would mean the
    // annotation grammar stopped matching and the guard went quiet.
    expect(counts).toEqual({ control: 3, prepend: 2, extend: 19, spacingMark: 2, incb: 52 });
  });
});
