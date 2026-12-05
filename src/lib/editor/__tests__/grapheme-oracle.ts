/**
 * The parsed oracle the grapheme conformance suites share.
 *
 * One import point for the official fixture and the generated class snapshot,
 * so the boundary suite, the annotation guard and the snapshot guard cannot
 * disagree about what they are testing. Fixture parsing lives in
 * `grapheme-fixture.ts`.
 */

import type { GraphemeClassName } from '../grapheme-classes';
import { parseFixture } from './grapheme-fixture';

export const FIXTURE_URL = new URL('./fixtures/GraphemeBreakTest-18.0.0.txt', import.meta.url);
export const FIXTURE_SHA256 = 'b0cf047ee94485bbdc846de2b902f5f8a815f6b674f9d04223cddadd91c9df31';
export const fixtureSource = await Bun.file(FIXTURE_URL).text();
export const fixtureCases = parseFixture(fixtureSource);

export const SNAPSHOT_URL = new URL('./fixtures/grapheme-classes-18.0.0.json', import.meta.url);
export const SNAPSHOT_SHA256 = '72f59572c7ed4136a77e441aefe0568f70e6375c425188a0d500de50bbba343c';

export type ClassSnapshot = {
  version: string;
  generator: string;
  sources: { name: string; url: string; sha256: string }[];
  classes: Record<GraphemeClassName, [string, string][]>;
};

export const classSnapshot = (await Bun.file(SNAPSHOT_URL).json()) as ClassSnapshot;

export function sameBoundaries(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((cluster, index) => cluster === right[index]);
}
