/**
 * The seven grapheme classes the conformance snapshot is defined over.
 *
 * One definition per class: the Unicode file the snapshot generator reads, the
 * values in that file, and the predicate the fallback answers the same
 * question with. The conformance guards and
 * `scripts/generate-grapheme-classes.mjs` both import this object, so a class
 * cannot mean one thing to the generator and another to the tests.
 */

import {
  isConsonant,
  isControl,
  isEmojiModifier,
  isExtend,
  isIncbExtend,
  isLinker,
  isPrepend,
  isSpacingMark,
} from './graphemes-properties';

export type GraphemeClassName =
  | 'control'
  | 'prepend'
  | 'extend'
  | 'spacingMark'
  | 'incbConsonant'
  | 'incbLinker'
  | 'incbExtend';

export type GraphemeClassDefinition = {
  /** Which Unicode file the snapshot generator extracts this class from. */
  readonly source: 'GraphemeBreakProperty' | 'InCB';
  /** The values that file assigns to the class. */
  readonly values: readonly string[];
  /** How the fallback answers the same question at runtime. */
  readonly accepts: (value: string) => boolean;
};

export const GRAPHEME_CLASSES = {
  control: {
    source: 'GraphemeBreakProperty',
    values: ['Control', 'CR', 'LF'],
    accepts: isControl,
  },
  prepend: {
    source: 'GraphemeBreakProperty',
    values: ['Prepend'],
    accepts: isPrepend,
  },
  // The fixture's `Extend` is GCB=Extend, which includes the emoji modifiers
  // that `\p{Grapheme_Extend}` does not, so the runtime answer is the union.
  extend: {
    source: 'GraphemeBreakProperty',
    values: ['Extend'],
    accepts: (value) => isExtend(value) || isEmojiModifier(value),
  },
  spacingMark: {
    source: 'GraphemeBreakProperty',
    values: ['SpacingMark'],
    accepts: isSpacingMark,
  },
  incbConsonant: {
    source: 'InCB',
    values: ['Consonant'],
    accepts: isConsonant,
  },
  incbLinker: {
    source: 'InCB',
    values: ['Linker'],
    accepts: isLinker,
  },
  incbExtend: {
    source: 'InCB',
    values: ['Extend'],
    accepts: isIncbExtend,
  },
} as const satisfies Record<GraphemeClassName, GraphemeClassDefinition>;
