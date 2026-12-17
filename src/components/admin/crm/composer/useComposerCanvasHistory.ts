'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ComposerBlock } from './types';

export interface ComposerCanvasHistory {
  canUndo: boolean;
  canRedo: boolean;
  commitChange: (nextBlocks: ComposerBlock[]) => void;
  handleUndo: () => void;
  handleRedo: () => void;
}

/**
 * Undo/redo for the visual composer's block list.
 *
 * One history stack, one internal-update guard and one window keyboard
 * listener. External replacements (template, draft load, parent update) reset
 * the stack; edits and undo/redo mark the update as internal so the sync effect
 * does not wipe the stack after an undo.
 */
export function useComposerCanvasHistory(
  blocks: ComposerBlock[],
  onChange: (blocks: ComposerBlock[]) => void
): ComposerCanvasHistory {
  const [history, setHistory] = useState<ComposerBlock[][]>([blocks]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const isInternalUpdate = useRef(false);

  // Commit changes to parent and push to undo/redo history
  const commitChange = useCallback(
    (nextBlocks: ComposerBlock[]) => {
      isInternalUpdate.current = true;
      onChange(nextBlocks);
      setHistory((prev) => {
        const sliced = prev.slice(0, historyIndex + 1);
        return [...sliced, nextBlocks];
      });
      setHistoryIndex((prev) => prev + 1);
    },
    [historyIndex, onChange]
  );

  // Synchronize history when external blocks change (e.g. from template or load draft)
  useEffect(() => {
    if (isInternalUpdate.current) {
      isInternalUpdate.current = false;
      return;
    }
    setHistory([blocks]);
    setHistoryIndex(0);
  }, [blocks]);

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const targetIndex = historyIndex - 1;
    const prevBlocks = history[targetIndex];
    if (prevBlocks) {
      isInternalUpdate.current = true;
      setHistoryIndex(targetIndex);
      onChange(prevBlocks);
    }
  }, [canUndo, historyIndex, history, onChange]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const targetIndex = historyIndex + 1;
    const nextBlocks = history[targetIndex];
    if (nextBlocks) {
      isInternalUpdate.current = true;
      setHistoryIndex(targetIndex);
      onChange(nextBlocks);
    }
  }, [canRedo, historyIndex, history, onChange]);

  // Keyboard shortcut for Undo / Redo
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  return { canUndo, canRedo, commitChange, handleUndo, handleRedo };
}
