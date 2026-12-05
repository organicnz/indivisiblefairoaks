#!/usr/bin/env bun
/**
 * Generate the grapheme class snapshot the conformance guard compares against.
 *
 * The snapshot is every code point's `Grapheme_Cluster_Break` for the classes
 * the fallback implements by table, plus the `InCB` values, extracted from the
 * official Unicode 18.0 files. The test reads it and checks all 1,114,112 code
 * points, so deleting or moving any table entry fails even when no conformance
 * case exercises that code point.
 *
 * The output is deterministic: ranges are sorted and merged, keys are emitted
 * in a fixed order, and the input checksums are recorded so a regenerated file
 * either matches the committed one or says exactly why it does not.
 *
 * The class names and their UCD values come from
 * `src/lib/editor/grapheme-classes.ts`, the object the conformance guards read,
 * so the generator and the tests cannot drift.
 *
 *   bun scripts/generate-grapheme-classes.mjs
 */

import { GRAPHEME_CLASSES } from '../src/lib/editor/grapheme-classes.ts';

const VERSION = '18.0.0';
const BASE = `https://www.unicode.org/Public/${VERSION}/ucd`;
const SOURCES = [
  { name: 'GraphemeBreakProperty.txt', url: `${BASE}/auxiliary/GraphemeBreakProperty.txt` },
  { name: 'DerivedCoreProperties.txt', url: `${BASE}/DerivedCoreProperties.txt` },
];

const OUTPUT = new URL(
  '../src/lib/editor/__tests__/fixtures/grapheme-classes-18.0.0.json',
  import.meta.url
);

/** A line is `start[..end] ; value # comment`. */
function parseRanges(text, matches) {
  const ranges = [];

  for (const line of text.split('\n')) {
    const match = line.match(/^([0-9A-F]+)(?:\.\.([0-9A-F]+))?\s*;\s*(.+?)\s*(?:#|$)/);
    if (!match) continue;

    const value = match[3].trim();
    if (!matches(value)) continue;

    ranges.push([Number.parseInt(match[1], 16), Number.parseInt(match[2] ?? match[1], 16)]);
  }

  return mergeRanges(ranges);
}

function mergeRanges(ranges) {
  const sorted = [...ranges].sort((left, right) => left[0] - right[0]);
  const merged = [];

  for (const [start, end] of sorted) {
    const previous = merged.at(-1);
    if (previous && start <= previous[1] + 1) {
      previous[1] = Math.max(previous[1], end);
    } else {
      merged.push([start, end]);
    }
  }

  return merged;
}

const hex = (codePoint) => codePoint.toString(16).padStart(4, '0');
const toHexRanges = (ranges) => ranges.map(([start, end]) => [hex(start), hex(end)]);

const fetched = await Promise.all(
  SOURCES.map(async (source) => {
    const response = await fetch(source.url);
    if (!response.ok) throw new Error(`${source.url}: HTTP ${response.status}`);

    const text = await response.text();
    const sha256 = new Bun.CryptoHasher('sha256').update(text).digest('hex');

    return { ...source, text, sha256 };
  })
);

const graphemeBreak = fetched.find((source) => source.name === 'GraphemeBreakProperty.txt');
const derivedCore = fetched.find((source) => source.name === 'DerivedCoreProperties.txt');
if (!graphemeBreak || !derivedCore) throw new Error('a source did not resolve');

function rangesFor(definition) {
  if (definition.source === 'InCB') {
    return parseRanges(derivedCore.text, (value) =>
      definition.values.some((expected) => value === `InCB; ${expected}`)
    );
  }

  return parseRanges(graphemeBreak.text, (value) => definition.values.includes(value));
}

const classes = Object.fromEntries(
  Object.entries(GRAPHEME_CLASSES).map(([name, definition]) => [name, rangesFor(definition)])
);

const snapshot = {
  version: VERSION,
  generator: 'scripts/generate-grapheme-classes.mjs',
  sources: fetched.map(({ name, url, sha256 }) => ({ name, url, sha256 })),
  classes: Object.fromEntries(
    Object.entries(classes).map(([name, ranges]) => [name, toHexRanges(ranges)])
  ),
};

await Bun.write(OUTPUT, `${JSON.stringify(snapshot, null, 2)}\n`);

for (const [name, ranges] of Object.entries(classes)) {
  const count = ranges.reduce((total, [start, end]) => total + (end - start + 1), 0);
  console.log(`${name.padEnd(16)} ${String(ranges.length).padStart(3)} ranges, ${count} code points`);
}
console.log(`wrote ${OUTPUT.pathname}`);
