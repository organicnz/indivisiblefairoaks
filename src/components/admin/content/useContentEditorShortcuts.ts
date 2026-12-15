'use client';

import { useEditorHistoryShortcuts } from '@/components/editor/useEditorHistoryShortcuts';

/**
 * The content editor's window-level shortcuts.
 *
 * The implementation is shared with the bulletin modal and the composer; this
 * wrapper stays because the content editor's call site and docs name it.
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
  useEditorHistoryShortcuts({ onSave, onUndo, onRedo });
}
