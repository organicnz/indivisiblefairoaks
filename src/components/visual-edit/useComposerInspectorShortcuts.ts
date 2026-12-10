'use client';

import type { Dispatch, RefObject, SetStateAction } from 'react';
import { useEffect, useRef } from 'react';
import type { VisualComposerMode, VisualComposerTab } from '@/types/unified';

export interface ComposerInspectorShortcutsOptions {
  open: boolean;
  inspectorMode: VisualComposerMode;
  /** The tabs the active mode offers, in strip order. */
  visibleTabs: readonly { id: string }[];
  setActiveTab: Dispatch<SetStateAction<VisualComposerTab>>;
  /** True while the footer is asking whether to throw pending edits away. */
  confirmDiscard: boolean;
  requestClose: () => void;
  requestNavigation: (direction: 'previous' | 'next') => void;
  handleDismissDiscard: () => void;
  onNavigateBlock?: (direction: 'previous' | 'next') => void;
  onMoveBlock?: (direction: 'up' | 'down') => void;
  isBatchMode: boolean;
  /** The panel, for focus containment and for returning focus on close. */
  asideRef: RefObject<HTMLElement | null>;
  /** The first interactive control, focused when the panel opens. */
  firstFocusRef: RefObject<HTMLButtonElement | null>;
  /*
   * The document handlers change with the draft, so a window listener reads
   * the latest one through these refs instead of re-registering per keystroke.
   */
  applyShortcutRef: RefObject<() => void>;
  undoShortcutRef: RefObject<() => void>;
  redoShortcutRef: RefObject<() => void>;
}

/**
 * The inspector's keyboard and focus contract.
 *
 * Three effects, one owner. The capture-phase listener makes the panel the
 * document shortcut owner while it is open: ⌘E closes it, ⌘S applies the draft,
 * ⌘Z/⌘⇧Z/⌘Y address the draft rather than the page behind it. The focus effects
 * move focus in on open and give it back on close, and the bubble listener owns
 * Escape and the Alt+Arrow family. Keeping them together is what stops the two
 * listeners from disagreeing about which surface owns a keystroke.
 */
export function useComposerInspectorShortcuts({
  open,
  inspectorMode,
  visibleTabs,
  setActiveTab,
  confirmDiscard,
  requestClose,
  requestNavigation,
  handleDismissDiscard,
  onNavigateBlock,
  onMoveBlock,
  isBatchMode,
  asideRef,
  firstFocusRef,
  applyShortcutRef,
  undoShortcutRef,
  redoShortcutRef,
}: ComposerInspectorShortcutsOptions): void {
  /**
   * Where focus came from, so closing can hand it back.
   *
   * A ref rather than state: remembering the element is not a render, and the
   * value must be readable in the focus effect without re-running it.
   */
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  /*
   * The panel owns the document shortcuts while it is open.
   *
   * ⌘E is the shortcut that opened this panel, so it reads as the shortcut to
   * close it. ⌘S, ⌘Z, ⌘⇧Z and ⌘Y address the draft, not the page behind it.
   * The overlay listens for all of them on `window`; without a capture-phase
   * owner, focus sitting on the page chrome could save or undo the document
   * underneath an unapplied draft. Capture runs before the overlay's bubble
   * listener and keeps the two surfaces from acting on the same keystroke.
   *
   * Text fields keep their native undo: the event is stopped before it reaches
   * the overlay, but its default action is left alone.
   */
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return;
      const key = e.key.toLowerCase();
      const target = e.target as HTMLElement | null;
      const typing =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (key === 'e' && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        e.stopImmediatePropagation();
        requestClose();
        return;
      }

      if (key === 's') {
        e.preventDefault();
        e.stopImmediatePropagation();
        applyShortcutRef.current();
        return;
      }

      if (key === 'z' || key === 'y') {
        if (typing) {
          // Native field undo/redo still runs; only the page-level shortcut is
          // suppressed. This is the same contract the panel had when the field
          // itself handled the key.
          e.stopImmediatePropagation();
          return;
        }
        e.preventDefault();
        e.stopImmediatePropagation();
        if (key === 'y' || e.shiftKey) redoShortcutRef.current();
        else undoShortcutRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, requestClose, applyShortcutRef, undoShortcutRef, redoShortcutRef]);

  // Remember where focus came from, and hand it back on close. A keyboard user
  // who opens the composer and closes it should land where they were, not at
  // the top of the document.
  useEffect(() => {
    if (open) {
      const active = document.activeElement;
      restoreFocusRef.current =
        active instanceof HTMLElement && active !== document.body ? active : null;
      return;
    }
    const target = restoreFocusRef.current;
    restoreFocusRef.current = null;
    target?.focus?.();
  }, [open]);

  // FR-4: Focus the first interactive element when the inspector opens.
  useEffect(() => {
    if (open && firstFocusRef.current) {
      // Defer to let the animation frame complete before stealing focus,
      // but do not steal focus if an element inside the inspector was already focused.
      const timer = setTimeout(() => {
        const active = document.activeElement;
        const inside = active && asideRef.current?.contains(active) && active !== asideRef.current;
        if (!inside) {
          firstFocusRef.current?.focus();
        }
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [open, asideRef, firstFocusRef]);

  /*
   * Alt+ArrowLeft / Alt+ArrowRight cycle tabs (block mode only); Alt+ArrowUp /
   * Alt+ArrowDown walk to the previous or next block; Escape asks to close. A
   * panel that covers a third of the screen and ignores Escape is a panel an
   * operator has to hunt a mouse to leave.
   */
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        // A portalled menu closes on the same key and owns it first: closing the
        // whole panel underneath an open dropdown would be two intentions on
        // one keystroke.
        const menuOpen = document.querySelector(
          '[data-radix-popper-content-wrapper], [role="menu"], [role="listbox"]'
        );
        if (menuOpen) return;
        e.preventDefault();
        if (confirmDiscard) {
          handleDismissDiscard();
        } else {
          requestClose();
        }
        return;
      }

      if (!e.altKey) return;
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName;
      if (
        tag === 'TEXTAREA' ||
        tag === 'INPUT' ||
        tag === 'SELECT' ||
        active?.isContentEditable ||
        active?.getAttribute('contenteditable') === 'true'
      ) {
        return;
      }

      /*
       * Shift + Up/Down reorders the active block on the page directly
       * from inside the inspector without losing editing state.
       */
      if (e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        if (!onMoveBlock || isBatchMode) return;
        e.preventDefault();
        onMoveBlock(e.key === 'ArrowUp' ? 'up' : 'down');
        return;
      }

      /*
       * Up and down walk the page. A batch has no single "next block" —
       * navigating would leave the selection behind — so it is not offered
       * there, and the shortcut does nothing rather than half a thing.
       */
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        if (!onNavigateBlock || isBatchMode) return;
        e.preventDefault();
        requestNavigation(e.key === 'ArrowUp' ? 'previous' : 'next');
        return;
      }

      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (inspectorMode !== 'block') return;
      e.preventDefault();
      setActiveTab((current) => {
        const idx = visibleTabs.findIndex((t) => t.id === current);
        const next =
          e.key === 'ArrowRight'
            ? visibleTabs[(idx + 1) % visibleTabs.length].id
            : visibleTabs[(idx - 1 + visibleTabs.length) % visibleTabs.length].id;
        return next as typeof current;
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    open,
    inspectorMode,
    visibleTabs,
    setActiveTab,
    confirmDiscard,
    handleDismissDiscard,
    requestClose,
    requestNavigation,
    onNavigateBlock,
    onMoveBlock,
    isBatchMode,
  ]);
}
