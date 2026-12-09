'use client';

import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { focusEditorFallback } from '@/components/ui/focusable';
import { clampFixedPanelPosition, type FixedPanelPosition } from './fixed-panel-position';

export interface ContextMenuState {
  x: number;
  y: number;
  blockIndex: number;
}

export interface OpenContextMenuInput extends ContextMenuState {
  returnFocus?: HTMLElement | null;
}

export interface VisualEditContextMenuApi {
  contextMenu: ContextMenuState | null;
  contextMenuPosition: FixedPanelPosition | null;
  contextMenuRef: { current: HTMLDivElement | null };
  openContextMenu: (input: OpenContextMenuInput) => void;
  closeContextMenu: (restoreFocus?: boolean) => void;
  handleContextMenuKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
}

/**
 * The on-canvas right-click menu.
 *
 * Owns its position, its focus trap, and every dismissal route: Escape, Tab,
 * a pointer outside, scroll and resize. The overlay supplies only the target
 * block and the focused element to return to.
 */
export interface VisualEditContextMenuOptions {
  documentLoadState: 'idle' | 'loading' | 'ready' | 'degraded';
  describeUnsaveableDocument: () => string | null;
}

export function useVisualEditContextMenu({
  documentLoadState,
  describeUnsaveableDocument,
}: VisualEditContextMenuOptions): VisualEditContextMenuApi {
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const contextMenuRef = useRef<HTMLDivElement>(null);
  const contextMenuReturnFocusRef = useRef<HTMLElement | null>(null);
  const [contextMenuPosition, setContextMenuPosition] = useState<FixedPanelPosition | null>(null);

  const openContextMenu = useCallback((input: OpenContextMenuInput) => {
    contextMenuReturnFocusRef.current = input.returnFocus ?? null;
    setContextMenu({ x: input.x, y: input.y, blockIndex: input.blockIndex });
  }, []);

  const closeContextMenu = useCallback((restoreFocus = false) => {
    const returnFocus = contextMenuReturnFocusRef.current;
    contextMenuReturnFocusRef.current = null;
    setContextMenu(null);
    if (!restoreFocus) return;
    queueMicrotask(() => {
      if (document.activeElement && document.activeElement !== document.body) return;
      if (returnFocus?.isConnected) {
        returnFocus.focus({ preventScroll: true });
        return;
      }
      focusEditorFallback();
    });
  }, []);

  useLayoutEffect(() => {
    if (!contextMenu) {
      setContextMenuPosition(null);
      return;
    }
    const menu = contextMenuRef.current;
    if (!menu) return;
    const rect = menu.getBoundingClientRect();
    setContextMenuPosition(
      clampFixedPanelPosition({
        x: contextMenu.x,
        y: contextMenu.y,
        width: rect.width,
        height: rect.height,
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
      })
    );
  }, [contextMenu]);

  const handleContextMenuKeyDown = useCallback(
    (event: ReactKeyboardEvent<HTMLDivElement>) => {
      if ((event.target as HTMLElement).closest('fieldset')) {
        event.stopPropagation();
        return;
      }
      if (event.key === 'Escape' || event.key === 'Tab') {
        event.preventDefault();
        event.stopPropagation();
        closeContextMenu(true);
        return;
      }
      if (
        event.key !== 'ArrowDown' &&
        event.key !== 'ArrowUp' &&
        event.key !== 'Home' &&
        event.key !== 'End'
      ) {
        event.stopPropagation();
        return;
      }

      const menu = contextMenuRef.current;
      if (!menu) return;
      const items = Array.from(
        menu.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])')
      );
      if (items.length === 0) {
        event.stopPropagation();
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      const current = items.indexOf(document.activeElement as HTMLElement);
      let next: number;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = items.length - 1;
      else if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % items.length;
      else next = current < 0 ? items.length - 1 : (current - 1 + items.length) % items.length;
      items[next]?.focus({ preventScroll: true });
    },
    [closeContextMenu]
  );

  useEffect(() => {
    if (!contextMenu) return;
    const menu = contextMenuRef.current;
    if (!menu) return;
    const first = menu.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])');
    (first ?? menu).focus({ preventScroll: true });
  }, [contextMenu]);

  // A menu of structural edits is not an invitation to make while the document
  // is loading, failed, or has no savable destination. Its actions are guarded,
  // but the menu itself should not appear over a read-only canvas.
  useEffect(() => {
    if (!contextMenu) return;
    if (documentLoadState === 'loading' || documentLoadState === 'idle') return;
    if (describeUnsaveableDocument()) closeContextMenu();
  }, [contextMenu, describeUnsaveableDocument, closeContextMenu, documentLoadState]);

  useEffect(() => {
    if (!contextMenu) return;
    const dismissOnPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && contextMenuRef.current?.contains(target)) return;
      closeContextMenu(false);
    };
    const dismissOnViewportChange = () => closeContextMenu(false);
    window.addEventListener('pointerdown', dismissOnPointerDown, true);
    window.addEventListener('scroll', dismissOnViewportChange, true);
    window.addEventListener('resize', dismissOnViewportChange);
    return () => {
      window.removeEventListener('pointerdown', dismissOnPointerDown, true);
      window.removeEventListener('scroll', dismissOnViewportChange, true);
      window.removeEventListener('resize', dismissOnViewportChange);
    };
  }, [contextMenu, closeContextMenu]);

  return {
    contextMenu,
    contextMenuPosition,
    contextMenuRef,
    openContextMenu,
    closeContextMenu,
    handleContextMenuKeyDown,
  };
}
