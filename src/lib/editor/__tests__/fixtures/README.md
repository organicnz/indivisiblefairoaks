# Unicode 18.0 grapheme cluster break test data

`GraphemeBreakTest-18.0.0.txt` is the official Unicode conformance file for
UAX #29 grapheme cluster boundaries, vendored **verbatim**. The conformance
suite reads it directly; nothing transforms or regenerates it.

| | |
|---|---|
| Source | <https://www.unicode.org/Public/18.0.0/ucd/auxiliary/GraphemeBreakTest.txt> |
| Version | 18.0.0 (file header, dated 2026-06-12) |
| Retrieved | 2026-12-04 |
| SHA-256 | `b0cf047ee94485bbdc846de2b902f5f8a815f6b674f9d04223cddadd91c9df31` |
| Size | 137,090 bytes, 883 lines, 853 test cases |
| License | [Unicode Terms of Use](https://www.unicode.org/terms_of_use.html); the copyright notice is retained in the file header |

## Refreshing

To confirm the vendored copy is the official release:

```sh
curl -fsSL https://www.unicode.org/Public/18.0.0/ucd/auxiliary/GraphemeBreakTest.txt \
  | shasum -a 256
```

To move to a new Unicode release, add the new versioned file, update the URL
and checksum above, update `graphemes-conformance.test.ts` (the pass counts and
the GB9c exception list are version-specific), and delete the old file. Do not
hand-edit the fixture: its value is that it is byte-identical to the published
file.
