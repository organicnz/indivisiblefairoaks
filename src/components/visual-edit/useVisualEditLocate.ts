'use client';

import { type RefObject, useCallback } from 'react';
import type { VisualSection } from '@/lib/visual-sections';
import { VISUAL_EDIT_ROOT_ATTR } from './visual-edit-root-attr';

/**
 * Resolve the editable root and the element that renders a block.
 *
 * The root is the active copy region, else the marked page root, else `main`.
 * A wrapper `main` with one multi-child element is unwrapped, because that
 * element is the document the section list was paired against.
 */
export function useVisualEditLocate(
  rootRef: RefObject<HTMLElement | null>,
  activeRegionId: string | null,
  sections: VisualSection[]
) {
  const findEffectiveVisualEditRoot = useCallback((): HTMLElement | null => {
    if (activeRegionId) {
      const region = document.querySelector<HTMLElement>(`[data-copy-region="${activeRegionId}"]`);
      if (region) return region;
    }
    const markedRoot = document.querySelector<HTMLElement>(`[${VISUAL_EDIT_ROOT_ATTR}]`);
    if (markedRoot) return markedRoot;
    const main = document.querySelector<HTMLElement>('main');
    if (!main) return null;
    if (
      main.children.length === 1 &&
      main.firstElementChild instanceof HTMLElement &&
      main.firstElementChild.children.length > 1
    ) {
      return main.firstElementChild;
    }
    return main;
  }, [activeRegionId]);

  const locate = useCallback(
    (blockIndex: number): HTMLElement | null => {
      const root = rootRef.current || findEffectiveVisualEditRoot();
      if (!root) return null;
      const section = sections.find((item) => item.blockIndex === blockIndex);
      if (!section || section.domIndex === null) return null;
      const element = root.children[section.domIndex];
      return element instanceof HTMLElement ? element : null;
    },
    [findEffectiveVisualEditRoot, rootRef, sections]
  );

  return { findEffectiveVisualEditRoot, locate };
}
