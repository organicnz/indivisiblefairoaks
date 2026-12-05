/**
 * The parsed oracle the grapheme conformance suites share.
 *
 * One module owns where the official fixture and the generated class snapshot
 * come from. Each loader is lazy and memoized, so a suite pays only for the
 * data it reads: the snapshot guard never parses the 853-case fixture, and the
 * boundary and annotation suites never load the snapshot. Fixture parsing
 * lives in `grapheme-fixture.ts`.
 */

import type { GraphemeClassName } from '../grapheme-classes';
import { parseFixture } from './grapheme-fixture';

export const FIXTURE_URL = new URL('./fixtures/GraphemeBreakTest-18.0.0.txt', import.meta.url);
export const FIXTURE_SHA256 = 'b0cf047ee94485bbdc846de2b902f5f8a815f6b674f9d04223cddadd91c9df31';

export const SNAPSHOT_URL = new URL('./fixtures/grapheme-classes-18.0.0.json', import.meta.url);
export const SNAPSHOT_SHA256 = '72f59572c7ed4136a77e441aefe0568f70e6375c425188a0d500de50bbba343c';

type FixtureCase = ReturnType<typeof parseFixture>[number];

let fixture: { source: string; cases: FixtureCase[] } | undefined;

/** The vendored fixture's text and parsed cases, read and parsed once. */
export async function loadFixture(): Promise<{ source: string; cases: FixtureCase[] }> {
  if (fixture) return fixture;

  const source = await Bun.file(FIXTURE_URL).text();
  fixture = { source, cases: parseFixture(source) };

  return fixture;
}

type ClassSnapshot = {
  version: string;
  generator: string;
  sources: { name: string; url: string; sha256: string }[];
  classes: Record<GraphemeClassName, [string, string][]>;
};

let snapshot: ClassSnapshot | undefined;

/** The generated class snapshot, read once. */
export async function loadSnapshot(): Promise<ClassSnapshot> {
  if (snapshot) return snapshot;

  const loaded: ClassSnapshot = await Bun.file(SNAPSHOT_URL).json();
  snapshot = loaded;

  return loaded;
}
