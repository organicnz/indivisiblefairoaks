'use client';

import { useFocusScopeBranch } from '@radix-ui/react-focus-scope';
import {
  type CSSProperties,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  EDITOR_EMOJI_PICKER_Z_INDEX,
  EMOJI_PICKER_PANEL_ESTIMATE,
  EMOJI_PICKER_PANEL_WIDTH,
} from './emoji-picker-panel';

const VIEWPORT_MARGIN = 8;

function samePanelStyle(a: CSSProperties | null, b: CSSProperties): boolean {
  return Boolean(
    a &&
      a.position === b.position &&
      a.left === b.left &&
      a.top === b.top &&
      a.bottom === b.bottom &&
      a.width === b.width &&
      a.maxHeight === b.maxHeight &&
      a.zIndex === b.zIndex &&
      a.pointerEvents === b.pointerEvents
  );
}

/**
 * Owns the emoji picker's portalled panel node, viewport placement, Radix
 * branch registration and initial focus of its search field. The trigger keeps
 * the text surface's selection; this hook never touches the document
 * selection.
 */
export function useEmojiPickerPanel(open: boolean) {
  const [panelNode, setPanelNode] = useState<HTMLDivElement | null>(null);
  const [panelStyle, setPanelStyle] = useState<CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  // The trigger lives inside the modal's focus and dismissable layers; the
  // panel is portalled outside their DOM subtrees. Register the panel as a
  // branch of both, or Radix reclaims focus from the search field and treats
  // a click on an emoji as an outside click that closes the whole dialog.
  useFocusScopeBranch(panelNode);

  const setPanelRef = useCallback((node: HTMLDivElement | null) => {
    panelRef.current = node;
    setPanelNode(node);
  }, []);

  const updatePosition = useCallback(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const width = Math.min(
      EMOJI_PICKER_PANEL_WIDTH,
      Math.max(0, viewportWidth - VIEWPORT_MARGIN * 2)
    );
    const left = Math.min(
      Math.max(rect.right - width, VIEWPORT_MARGIN),
      Math.max(VIEWPORT_MARGIN, viewportWidth - width - VIEWPORT_MARGIN)
    );
    const measuredHeight = panelRef.current?.getBoundingClientRect().height ?? 0;
    const panelHeight = measuredHeight > 0 ? measuredHeight : EMOJI_PICKER_PANEL_ESTIMATE;
    const spaceBelow = viewportHeight - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const openAbove = spaceBelow < panelHeight && spaceAbove > spaceBelow;
    const available = openAbove ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(120, Math.min(viewportHeight - VIEWPORT_MARGIN * 2, available));
    const next: CSSProperties = {
      position: 'fixed',
      left,
      width,
      maxHeight,
      zIndex: EDITOR_EMOJI_PICKER_Z_INDEX,
      // A modal Radix Dialog disables pointer events on `body` outside its
      // layer. The panel is a body child, so it must explicitly re-enable them
      // or every mouse click lands on an inert surface.
      pointerEvents: 'auto',
      ...(openAbove
        ? { bottom: Math.max(VIEWPORT_MARGIN, viewportHeight - rect.top + 4) }
        : { top: Math.max(VIEWPORT_MARGIN, rect.bottom + 4) }),
    };
    setPanelStyle((previous) => (samePanelStyle(previous, next) ? previous : next));
  }, [open]);

  // Focus after the branch registries have painted, not in the same commit.
  // Radix publishes the focus-scope branch on a following render; focusing
  // before that makes the scope see the search field as outside and pull focus
  // back to the dialog's last focused element. When that trap wins the race,
  // retry on the next frames until the branch is registered; in environments
  // without a trapped modal the first attempt sticks and no frame is scheduled.
  useEffect(() => {
    if (!open || !panelNode) return;
    let frame = 0;
    let attempts = 0;
    const focusSearch = () => {
      const input = searchRef.current;
      if (!input) return;
      if (panelRef.current?.contains(document.activeElement)) return;
      input.focus();
      if (attempts >= 10 || panelRef.current?.contains(document.activeElement)) return;
      attempts += 1;
      frame = window.requestAnimationFrame(focusSearch);
    };
    const timer = window.setTimeout(focusSearch, 0);
    return () => {
      window.clearTimeout(timer);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [open, panelNode]);

  useLayoutEffect(() => {
    if (!open) {
      setPanelStyle(null);
      return;
    }
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

  return { triggerRef, panelRef, searchRef, setPanelRef, panelStyle };
}
