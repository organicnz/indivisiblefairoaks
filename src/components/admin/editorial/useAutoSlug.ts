'use client';

import { useCallback, useState } from 'react';

export interface AutoSlugOptions {
  /**
   * Whether the document starts with an author-owned slug.
   *
   * An existing row starts touched, so saving never renames a live URL by
   * accident however the title is edited afterwards. A new document starts
   * untouched, so the first title types the URL.
   */
  initialTouched: boolean;
  /** The one rule that turns this document's title into its slug. */
  slugify: (title: string) => string;
}

export interface AutoSlug {
  /** The author took the slug over. Auto-derivation stops here. */
  markTouched: () => void;
  /** A new document in the same editor moves the rule back to its start. */
  resetTouched: (touched: boolean) => void;
  /** The slug to store for this title: derived while untouched, kept after. */
  deriveSlug: (title: string, currentSlug: string) => string;
}

/**
 * The title-to-slug rule every document editor shares.
 *
 * The content editor and the bulletin modal each carried their own copy of
 * "derive until the author types in the field, then never again", including
 * the flag that remembers it. The state is the same in both, so it lives in
 * one hook; only the slug rule is passed in, because a post and a bulletin
 * sanitize a title differently.
 *
 * The rule is not cosmetic: re-deriving a saved document's slug silently
 * renames a live URL, which is why an existing row starts `touched`.
 */
export function useAutoSlug({ initialTouched, slugify }: AutoSlugOptions): AutoSlug {
  const [touched, setTouched] = useState(initialTouched);

  const markTouched = useCallback(() => setTouched(true), []);
  const resetTouched = useCallback((next: boolean) => setTouched(next), []);

  const deriveSlug = useCallback(
    (title: string, currentSlug: string) => (touched ? currentSlug : slugify(title)),
    [touched, slugify]
  );

  return { markTouched, resetTouched, deriveSlug };
}
