// @vitest-environment node

/**
 * The fixture annotations reach 87 code points; this guard compares all
 * 1,114,112 of them with the snapshot generated from GraphemeBreakProperty and
 * DerivedCoreProperties (`scripts/generate-grapheme-classes.mjs`), so a table
 * edit no official case exercises fails rather than changing segmentation.
 */

import { describe, expect, it } from 'vitest';
import { GRAPHEME_CLASSES, type GraphemeClassName } from '../grapheme-classes';
import { loadSnapshot, SNAPSHOT_SHA256, SNAPSHOT_URL } from './grapheme-oracle';

const snapshot = await loadSnapshot();
const CLASS_NAMES = Object.keys(GRAPHEME_CLASSES).filter((name): name is GraphemeClassName =>
  Object.hasOwn(GRAPHEME_CLASSES, name)
);

describe('grapheme snapshot guard', () => {
  it('classifies every code point as Unicode 18 does', async () => {
    const bytes = await Bun.file(SNAPSHOT_URL).arrayBuffer();

    expect(new Bun.CryptoHasher('sha256').update(bytes).digest('hex')).toBe(SNAPSHOT_SHA256);
    expect(snapshot.version).toBe('18.0.0');
    expect(snapshot.sources.map((source) => source.name)).toEqual([
      'GraphemeBreakProperty.txt',
      'DerivedCoreProperties.txt',
    ]);
    expect(Object.keys(snapshot.classes).sort()).toEqual([...CLASS_NAMES].sort());

    // One bit per class, so 1.1 million comparisons are a typed-array lookup
    // rather than a range scan per code point.
    const expected = new Uint8Array(0x110000);

    for (const [index, name] of CLASS_NAMES.entries()) {
      for (const [start, end] of snapshot.classes[name]) {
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
        const actual = GRAPHEME_CLASSES[name].accepts(value);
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
