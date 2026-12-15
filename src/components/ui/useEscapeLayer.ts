'use client';

import { type RefObject, useEffect, useRef } from 'react';

/**
 * Claim Escape for an inline layer while it is mounted or open.
 *
 * Radix dialogs listen for Escape on `document` in the capture phase. A React
 * `onKeyDown` on a menu, popover or field inside the dialog runs after that, so
 * stopping propagation there is too late: the dialog has already closed. A
 * `window` capture listener runs first, closes the inline layer, and stops the
 * event before the dialog sees it.
 *
 * The layer only claims the key when the event starts inside its element. A
 * dialog stacked above it therefore keeps Escape, and an unrelated keystroke
 * elsewhere is never swallowed.
 */
export function useEscapeLayer<T extends HTMLElement>(
  active: boolean,
  layerRef: RefObject<T | null>,
  onEscape: () => void
): void {
  const onEscapeRef = useRef(onEscape);
  useEffect(() => {
    onEscapeRef.current = onEscape;
  });

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      const layer = layerRef.current;
      if (!layer || !(event.target instanceof Node) || !layer.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      onEscapeRef.current();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [active, layerRef]);
}
