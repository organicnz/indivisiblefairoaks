'use client';

import { createContext, type ReactNode, useContext, useMemo } from 'react';

/**
 * The history actions a rich-text surface exposes to its toolbar.
 *
 * The stack itself belongs to the document surface (`useEditorHistory`). This
 * context is only the bridge that lets every shared rich control inherit those
 * actions: `Editor.InlineToolbar` renders undo/redo from it, so the block
 * editor, the composer's rich fields and the recipient table cells cannot
 * drift into private history buttons.
 */
export interface EditorHistoryControls {
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
}

const EditorHistoryContext = createContext<EditorHistoryControls | null>(null);

export interface EditorHistoryProviderProps {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  children: ReactNode;
}

export function EditorHistoryProvider({
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  children,
}: EditorHistoryProviderProps) {
  const value = useMemo<EditorHistoryControls>(
    () => ({ canUndo, canRedo, undo: onUndo, redo: onRedo }),
    [canRedo, canUndo, onRedo, onUndo]
  );
  return <EditorHistoryContext.Provider value={value}>{children}</EditorHistoryContext.Provider>;
}

/** The nearest rich surface's history, or null outside a provider. */
export function useEditorHistoryControls(): EditorHistoryControls | null {
  return useContext(EditorHistoryContext);
}
