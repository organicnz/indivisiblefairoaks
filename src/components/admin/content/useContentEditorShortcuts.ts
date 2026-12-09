'use client';

import { useEffect, useRef } from 'react';

/**
 * The editor-wide keyboard shortcuts: save, undo and redo.
 *
 * Undo/redo are intercepted rather than left to the browser. Inside a
 * contenteditable the native version walks the DOM's own edit history, which
 * knows nothing about the block model — it would undo a character the model no
 * longer has, and silently disagree with what is on screen.
 *
 * Handlers live in refs so a re-render does not detach and reattach the window
 * listener, and the listener never reads a stale callback.
 */
export function useContentEditorShortcuts({
  onSave,
  onUndo,
  onRedo,
}: {
  onSave: () => void;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const saveRef = useRef(onSave);
  const undoRef = useRef(onUndo);
  const redoRef = useRef(onRedo);

  useEffect(() => {
    saveRef.current = onSave;
    undoRef.current = onUndo;
    redoRef.current = onRedo;
  }, [onRedo, onSave, onUndo]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const meta = event.metaKey || event.ctrlKey;
      if (!meta) return;

      // Cmd/Ctrl+S: the browser's "save the page" dialog is never what an author
      // means inside an editor.
      if (event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveRef.current();
        return;
      }

      if (event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redoRef.current();
        else undoRef.current();
        return;
      }
      // Cmd+Y is the Windows spelling of redo; both are expected to work.
      if (event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redoRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
