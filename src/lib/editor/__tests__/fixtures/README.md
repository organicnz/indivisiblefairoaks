# Unicode 18.0 grapheme test data

Two files, both derived from the official Unicode 18.0 data release.

## `GraphemeBreakTest-18.0.0.txt`

The official conformance file for UAX #29 grapheme cluster boundaries, vendored
**verbatim**. The boundary and annotation suites load it through
`loadFixture()` in `grapheme-oracle.ts`; nothing transforms or regenerates it.

| | |
|---|---|
| Source | <https://www.unicode.org/Public/18.0.0/ucd/auxiliary/GraphemeBreakTest.txt> |
| Version | 18.0.0 (file header, dated 2026-06-12) |
| Retrieved | 2026-12-04 |
| SHA-256 | `b0cf047ee94485bbdc846de2b902f5f8a815f6b674f9d04223cddadd91c9df31` |
| Size | 137,090 bytes, 883 lines, 853 test cases |
| License | [Unicode Terms of Use](https://www.unicode.org/terms_of_use.html); the copyright notice is retained in the file header |

## `grapheme-classes-18.0.0.json`

The per-class snapshot the table guard compares the module against, loaded
through `loadSnapshot()` in `grapheme-oracle.ts`: for
`control`, `prepend`, `extend`, `spacingMark`, `incbConsonant`, `incbLinker`
and `incbExtend`, the code point ranges that `GraphemeBreakProperty.txt` and
`DerivedCoreProperties.txt` define. The suite checks all seven predicates for
every one of the 1,114,112 code points, which is what catches an edit to a
table entry no official conformance case reaches — the Unicode 18 additions to
`InCB`, the reserved control ranges, and the `Prepend` code points outside the
exercised set.

It is generated, not hand-written:

```sh
bun scripts/generate-grapheme-classes.mjs
```

The class names and the UCD values each one comes from are defined once in
`src/lib/editor/grapheme-classes.ts`. The generator imports that object rather
than restating the mapping, and the conformance guards read the same one.

| | |
|---|---|
| Inputs | [GraphemeBreakProperty.txt](https://www.unicode.org/Public/18.0.0/ucd/auxiliary/GraphemeBreakProperty.txt), [DerivedCoreProperties.txt](https://www.unicode.org/Public/18.0.0/ucd/DerivedCoreProperties.txt) |
| Input SHA-256 | recorded in the file's `sources` array |
| Output SHA-256 | `72f59572c7ed4136a77e441aefe0568f70e6375c425188a0d500de50bbba343c` |
| Size | 52,688 bytes |
| Determinism | ranges are sorted and merged and keys are emitted in a fixed order; the file is excluded from Biome, so rerunning the generator against the same inputs reproduces these exact bytes |
| License | [Unicode Terms of Use](https://www.unicode.org/terms_of_use.html) |

The snapshot is transformed data rather than a verbatim copy, and the
generator is committed so it is byte-regenerable: rerunning it against the
same inputs reproduces the file exactly. The file is excluded from Biome's
formatter in `biome.json` because a generated artifact with a pinned checksum
must not be silently rewritten by a formatter upgrade;
`graphemes-snapshot-guard.test.ts` asserts the checksum above, so a
regeneration that changes the data fails until the new value is recorded here
and in the test.

## Refreshing

To confirm the vendored conformance file is the official release:

```sh
curl -fsSL https://www.unicode.org/Public/18.0.0/ucd/auxiliary/GraphemeBreakTest.txt \
  | shasum -a 256
```

To move to a new Unicode release, update `VERSION` in
`scripts/generate-grapheme-classes.mjs`, add the new conformance file, update
the URLs above and in `grapheme-oracle.ts` (both checksums),
`graphemes-snapshot-guard.test.ts` (the snapshot version), update
`graphemes-conformance.test.ts` (the 853 case count, the pass counts and the
GB9c exception list) and `graphemes-annotation-guard.test.ts` (the
87-code-point count and the per-class counts) — every one of those is
version-specific —
regenerate the snapshot, and delete the old files. Do not hand-edit either
file: their value is that they are reproducible from the published data.
