/**
 * The class prefix that identifies a block's structure rather than its look.
 *
 * `cw-callout`, `cw-callout--info`, `cw-table` and friends are how the block
 * parser recognises what a wrapper is. They travel in `class` because the
 * sanitizer's allow-list permits it (and does not permit `data-*`), which puts
 * them in the same attribute as every design utility. The two must not be
 * treated alike: a design reset may replace every look on a block, and the
 * block still has to parse as the same kind of block afterwards.
 *
 * This module has no imports so both the renderer and the definitions can use
 * it without a cycle.
 */
const STRUCTURAL_CLASS_RE = /^cw(?:-|$)/;

/** True for a `cw` or `cw-*` class token; false for `cwx`, `custom-cw`, etc. */
export function isStructuralBlockClass(token: string): boolean {
  return STRUCTURAL_CLASS_RE.test(token);
}
