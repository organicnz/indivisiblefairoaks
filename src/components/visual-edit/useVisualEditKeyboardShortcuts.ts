'use client';

import { useEffect } from 'react';

export interface VisualEditShortcutOptions {
  enabled: boolean;
  isAdmin: boolean;
  contentRow: unknown;
  activeBlockIndex: number | null;
  setActiveBlockIndex: (index: number | null) => void;
  selectedBlockIds: ReadonlySet<string>;
  selectedBlockIndexes: ReadonlySet<number>;
  blocksRef: { current: unknown[] };
  inlineSessionRef: { current: unknown };
  locate: (blockIndex: number) => HTMLElement | null;
  saveDocument: (successMessage: string) => void | Promise<void>;
  handleUndo: () => void;
  handleRedo: () => void;
  handleMoveSection: (blockIndex: number, direction: 'up' | 'down') => void;
  handleDuplicateSection: (blockIndex: number) => void;
  handleOpenEditSection: (blockIndex: number) => void;
  selectBlockOnly: (blockIndex: number) => void;
  toggleBlockSelection: (blockIndex: number) => void;
  clearSelection: () => void;
  isVisualComposerOpen: boolean;
  closeVisualComposer: () => void;
  openVisualComposer: (mode: 'block' | 'section', blockIndex: number) => void;
  handleOpenBlockLibrary: (blockIndex: number | null) => void;
  toggleInspector: () => void;
  contextMenu: unknown;
  closeContextMenu: (restoreFocus?: boolean) => void;
  deleteConfirmIndexes: number[] | null;
  pendingRegionSwitch: { stage: 'page-confirm' | 'composer-close' } | null;
  reorderConfirm: unknown;
  setPendingRegionSwitch: (value: null) => void;
  setDeleteConfirmIndexes: (value: number[] | null) => void;
  setReorderConfirm: (value: null) => void;
  setCommandPaletteOpen: (updater: (open: boolean) => boolean) => void;
  setShortcutsOpen: (updater: (open: boolean) => boolean) => void;
  setDiffOpen: (updater: (open: boolean) => boolean) => void;
  setPageNavigatorOpen: (updater: (open: boolean) => boolean) => void;
  setDataPointDrawerOpen: (updater: (open: boolean) => boolean) => void;
  setA11yAuditorOpen: (updater: (open: boolean) => boolean) => void;
}

/**
 * The overlay's global keyboard contract.
 *
 * A field owns its editing shortcuts. Save is the one document command that
 * still applies while a field has focus. Plain J/K and Enter navigate and edit
 * a section only where no dialog, field or composer owns the keyboard.
 */
export function useVisualEditKeyboardShortcuts(options: VisualEditShortcutOptions) {
  const {
    enabled,
    isAdmin,
    contentRow,
    activeBlockIndex,
    setActiveBlockIndex,
    selectedBlockIds,
    selectedBlockIndexes,
    blocksRef,
    inlineSessionRef,
    locate,
    saveDocument,
    handleUndo,
    handleRedo,
    handleMoveSection,
    handleDuplicateSection,
    handleOpenEditSection,
    selectBlockOnly,
    toggleBlockSelection,
    clearSelection,
    isVisualComposerOpen,
    closeVisualComposer,
    openVisualComposer,
    handleOpenBlockLibrary,
    toggleInspector,
    contextMenu,
    closeContextMenu,
    deleteConfirmIndexes,
    pendingRegionSwitch,
    reorderConfirm,
    setPendingRegionSwitch,
    setDeleteConfirmIndexes,
    setReorderConfirm,
    setCommandPaletteOpen,
    setShortcutsOpen,
    setDiffOpen,
    setPageNavigatorOpen,
    setDataPointDrawerOpen,
    setA11yAuditorOpen,
  } = options;

  useEffect(() => {
    if (!enabled || !isAdmin) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && contextMenu) {
        event.preventDefault();
        closeContextMenu(true);
        return;
      }
      const target = event.target as HTMLElement;
      const key = event.key.toLowerCase();
      const mod = event.metaKey || event.ctrlKey;
      const isTyping =
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable;
      /*
       * A field owns its editing shortcuts. Letting ⌘Z, ⌘D, ⌘⌫ or formatting
       * keys fall through here made typing in the alt-text or link dialog undo,
       * duplicate, or delete the page behind the dialog. Save is the one
       * document command that still applies while a field has focus.
       */
      if (isTyping && !(mod && key === 's')) return;

      if (
        key === 'escape' &&
        (pendingRegionSwitch?.stage === 'page-confirm' ||
          deleteConfirmIndexes !== null ||
          reorderConfirm !== null)
      ) {
        event.preventDefault();
        setPendingRegionSwitch(null);
        setDeleteConfirmIndexes(null);
        setReorderConfirm(null);
        return;
      }

      /*
       * Plain-key navigation: J/K move the selected section, Enter edits it.
       * These are the shortcuts the cheat sheet has always advertised, and they
       * only run where no field, dialog or menu owns the keyboard — otherwise
       * typing "j" in a URL field would jump the page.
       */
      if (!mod && !event.altKey) {
        const overlayOpen = Boolean(
          document.querySelector('[role="dialog"], [role="menu"], [role="listbox"]')
        );
        if (!isTyping && !overlayOpen && !isVisualComposerOpen) {
          if (key === 'j' || key === 'k') {
            const total = blocksRef.current.length;
            if (total > 0) {
              event.preventDefault();
              const current = activeBlockIndex ?? (key === 'j' ? -1 : total);
              const step = key === 'j' ? 1 : -1;
              const next = Math.min(total - 1, Math.max(0, current + step));
              // Move the frame first. Shift adds the block to the existing
              // selection; a plain key replaces it. Calling selectBlockOnly
              // before the toggle would replace the selection and then remove
              // the very block just selected.
              setActiveBlockIndex(next);
              if (event.shiftKey) toggleBlockSelection(next);
              else selectBlockOnly(next);
              locate(next)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              return;
            }
          }
          if (key === 'enter' && activeBlockIndex !== null) {
            const onControl =
              typeof target?.closest === 'function' &&
              Boolean(
                target.closest(
                  'button, a[href], input, textarea, select, [role="button"], [role="menuitem"]'
                )
              );
            if (!onControl) {
              event.preventDefault();
              handleOpenEditSection(activeBlockIndex);
              return;
            }
          }
          if ((key === 'delete' || key === 'backspace') && activeBlockIndex !== null) {
            const onControl =
              typeof target?.closest === 'function' &&
              Boolean(
                target.closest(
                  'button, a[href], input, textarea, select, [role="button"], [role="menuitem"]'
                )
              );
            if (!onControl) {
              event.preventDefault();
              if (selectedBlockIndexes.size > 1) {
                setDeleteConfirmIndexes(Array.from(selectedBlockIndexes));
              } else {
                setDeleteConfirmIndexes([activeBlockIndex]);
              }
              return;
            }
          }
        }
        // Escape collapses a multi-selection back to the active block. A single
        // selection is left alone: it is the normal working state, not a mode.
        // While the composer is open it owns Escape: collapsing the selection
        // behind the panel would change what the operator is looking at without
        // anything on screen explaining why.
        if (key === 'escape' && !isTyping && !isVisualComposerOpen && selectedBlockIds.size > 1) {
          if (activeBlockIndex !== null) selectBlockOnly(activeBlockIndex);
          else clearSelection();
          return;
        }
      }

      if (!mod) return;
      // Command palette spotlight (⌘K / Ctrl+K)
      if (key === 'k') {
        const sel = window.getSelection();
        if (
          (inlineSessionRef.current as { element?: HTMLElement } | null) &&
          sel &&
          !sel.isCollapsed &&
          sel.toString().trim()
        ) {
          return;
        }
        event.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
        return;
      }
      if (key === 's') {
        event.preventDefault();
        void saveDocument(contentRow ? 'Page saved to Supabase' : 'Page connected to Supabase CMS');
        return;
      }
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      // Section navigation shortcuts
      if (key === 'arrowup' && event.shiftKey) {
        event.preventDefault();
        if (activeBlockIndex !== null && activeBlockIndex > 0) {
          handleMoveSection(activeBlockIndex, 'up');
        }
        return;
      }
      if (key === 'arrowdown' && event.shiftKey) {
        event.preventDefault();
        if (activeBlockIndex !== null && activeBlockIndex < blocksRef.current.length - 1) {
          handleMoveSection(activeBlockIndex, 'down');
        }
        return;
      }
      // Duplicate section (⌘D)
      if (key === 'd' && !event.shiftKey && activeBlockIndex !== null) {
        event.preventDefault();
        handleDuplicateSection(activeBlockIndex);
        return;
      }
      // Delete section (⌘⌫ or ⌘Delete) with confirmation
      if (key === 'backspace' || key === 'delete') {
        event.preventDefault();
        if (selectedBlockIndexes.size > 1) {
          setDeleteConfirmIndexes(Array.from(selectedBlockIndexes));
        } else if (activeBlockIndex !== null) {
          setDeleteConfirmIndexes([activeBlockIndex]);
        }
        return;
      }
      // Toggle shortcuts help (⌘/)
      if (key === '/') {
        event.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }
      // Visual Diff Review (⌘⇧V or ⌘⇧R)
      if ((key === 'v' || key === 'r') && event.shiftKey) {
        event.preventDefault();
        setDiffOpen((prev) => !prev);
        return;
      }
      // Visual Composer Inspector (⌘E)
      if (key === 'e' && !event.shiftKey) {
        event.preventDefault();
        if (isVisualComposerOpen) closeVisualComposer();
        else openVisualComposer('block', activeBlockIndex ?? 0);
        return;
      }
      // Visual Composer Block Library (⌘⇧E)
      if (key === 'e' && event.shiftKey) {
        event.preventDefault();
        handleOpenBlockLibrary(activeBlockIndex);
        return;
      }
      // Visual Composer Structure Navigator & Tree (⌘7)
      if (key === '7' || (key === 'n' && event.shiftKey)) {
        event.preventDefault();
        setPageNavigatorOpen((prev) => !prev);
        return;
      }
      // DataPoints Matrix Drawer (⌘⇧D)
      if (key === 'd' && event.shiftKey) {
        event.preventDefault();
        setDataPointDrawerOpen((prev) => !prev);
        return;
      }
      // Civic A11y & Health Audit (⌘⇧A)
      if (key === 'a' && event.shiftKey) {
        event.preventDefault();
        setA11yAuditorOpen((prev) => !prev);
        return;
      }
      // Inspector HUD Toggle (⌘I without shift, outside editable target)
      if (key === 'i' && !event.shiftKey) {
        const isEditable =
          target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;
        if (!isEditable) {
          event.preventDefault();
          toggleInspector();
          return;
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeBlockIndex,
    blocksRef,
    clearSelection,
    closeContextMenu,
    closeVisualComposer,
    contentRow,
    contextMenu,
    deleteConfirmIndexes,
    enabled,
    handleDuplicateSection,
    handleMoveSection,
    handleOpenBlockLibrary,
    handleOpenEditSection,
    handleRedo,
    handleUndo,
    inlineSessionRef,
    isAdmin,
    isVisualComposerOpen,
    locate,
    openVisualComposer,
    pendingRegionSwitch,
    reorderConfirm,
    saveDocument,
    selectBlockOnly,
    setActiveBlockIndex,
    selectedBlockIds,
    selectedBlockIndexes,
    setA11yAuditorOpen,
    setCommandPaletteOpen,
    setDataPointDrawerOpen,
    setDeleteConfirmIndexes,
    setDiffOpen,
    setPageNavigatorOpen,
    setPendingRegionSwitch,
    setReorderConfirm,
    setShortcutsOpen,
    toggleBlockSelection,
    toggleInspector,
  ]);
}
