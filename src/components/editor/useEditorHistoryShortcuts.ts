'use client';

import { useEffect, useRef } from 'react';

export interface EditorHistoryShortcutsOptions {
  /** Off while the owning surface is closed or another layer owns the keys. */
  enabled?: boolean;
  onUndo: () => void;
  onRedo: () => void;
  /** When supplied, Cmd/Ctrl+S calls this instead of the browser save dialog. */
  onSave?: () => void;
  /**
   * Listen in the capture phase so a panel can claim the shortcut before an
   * outer overlay's bubble listener sees the same event.
   */
  capture?: boolean;
  /**
   * Let plain form controls keep their browser-native undo/redo while the
   * event is still stopped from reaching an outer editor. Contenteditable rich
   * surfaces never use native undo: its DOM history disagrees with the model.
   */
  preserveNativeFieldUndo?: boolean;
}

function isPlainFormField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT';
}

/**
 * One keyboard contract for document history across every editor surface.
 *
 * Cmd/Ctrl+Z and Cmd/Ctrl+Shift+Z (plus Cmd/Ctrl+Y) address the surface's own
 * snapshot stack, not the browser's DOM edit history. Cmd/Ctrl+S is optional
 * because only a document editor has a save action; the composition surfaces
 * decide whether a field keeps its native undo.
 */
export function useEditorHistoryShortcuts({
  enabled = true,
  onUndo,
  onRedo,
  onSave,
  capture = false,
  preserveNativeFieldUndo = false,
}: EditorHistoryShortcutsOptions): void {
  const handlers = useRef({ onUndo, onRedo, onSave });
  handlers.current = { onUndo, onRedo, onSave };

  useEffect(() => {
    if (!enabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      const key = event.key.toLowerCase();

      if (key === 's') {
        if (!handlers.current.onSave) return;
        event.preventDefault();
        if (capture) event.stopImmediatePropagation();
        handlers.current.onSave();
        return;
      }

      if (key !== 'z' && key !== 'y') return;

      if (preserveNativeFieldUndo && isPlainFormField(event.target)) {
        // Keep the browser's field undo, but stop the outer document surface
        // from treating the same keystroke as its own history action.
        if (capture) event.stopImmediatePropagation();
        return;
      }

      event.preventDefault();
      if (capture) event.stopImmediatePropagation();
      if (key === 'y' || event.shiftKey) handlers.current.onRedo();
      else handlers.current.onUndo();
    };
    window.addEventListener('keydown', onKeyDown, capture);
    return () => window.removeEventListener('keydown', onKeyDown, capture);
  }, [capture, enabled, preserveNativeFieldUndo]);
}
