'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { editableForNode } from '@/lib/rich-text-dom';
import {
  EMPTY_SELECTION_FORMAT,
  readSelectionFormat,
  type SelectionFormat,
  selectionFormatEquals,
} from '@/lib/rich-text-format';

/**
 * Which gesture signals a selection-format subscription observes in addition
 * to document `selectionchange`.
 *
 * - `selection` is the block region: root capture handlers call `refresh` for
 *   their own editable, and only document `selectionchange` is shared.
 * - `document` is the composer toolbar: pointer, keyboard and input gestures
 *   are observed in capture phase so a list toolbar follows the active item.
 * - `element` is an editable root outside those handlers: document capture
 *   listeners filter focus, keyup, mouseup and input to the live external
 *   overlay element or focused table cell, including a late/replaced target.
 */
export type SelectionFormatSignalMode = 'selection' | 'document' | 'element';

export interface UseSelectionFormatOptions {
  /** Resolve the editable whose live/remembered selection drives the format. */
  getEditor: () => HTMLElement | null;
  /** Keep subscriptions installed while true. Defaults to true. */
  enabled?: boolean;
  /** Gesture signals observed beside document `selectionchange`. */
  signals?: SelectionFormatSignalMode;
  /**
   * Element observed in `element` mode. When omitted, gesture events resolve
   * `getEditor()` at event time, which is how a focused table cell follows its
   * editable even if the target appears after the subscription starts.
   */
  element?: HTMLElement | null;
  /** Record a gesture's range before its format is read. */
  onGesture?: (editor: HTMLElement) => void;
  /**
   * Gate signal-driven reads. Return false to leave the current format alone
   * while focus or selection is outside the editor. Explicit `refresh` bypasses
   * this gate.
   */
  shouldSync?: (editor: HTMLElement | null) => boolean;
  /**
   * Treat a live selection inside another contentEditable as no format even
   * when it is collapsed. The block region uses this so moving the caret to a
   * different block clears the previous block's pressed state instead of
   * falling back to its remembered range.
   */
  clearOnForeignEditable?: boolean;
}

export interface SelectionFormatController {
  /** The current inline format for the subscribed editable. */
  format: SelectionFormat;
  /**
   * Read and update immediately. Pass an editor to read a specific editable;
   * omit it to resolve `getEditor()`. This bypasses `shouldSync` so command,
   * dialog and insertion paths always refresh the surface they changed.
   */
  refresh: (editor?: HTMLElement | null) => void;
}

/** Whether the live selection belongs to a different editable or crosses it. */
function selectionIsForeign(editor: HTMLElement): boolean {
  const live = window.getSelection();
  if (!live || live.rangeCount === 0) return false;
  const range = live.getRangeAt(0);
  const startEditable = editableForNode(range.startContainer);
  const endEditable = editableForNode(range.endContainer);
  return Boolean(
    (startEditable && startEditable !== editor) ||
      (endEditable && endEditable !== editor) ||
      (!range.collapsed && !editor.contains(range.commonAncestorContainer))
  );
}

function formatForEditor(
  editor: HTMLElement | null,
  clearOnForeignEditable: boolean
): SelectionFormat {
  if (!editor) return EMPTY_SELECTION_FORMAT;
  if (clearOnForeignEditable && selectionIsForeign(editor)) return EMPTY_SELECTION_FORMAT;
  return readSelectionFormat(editor);
}

/**
 * The one owner of "read the selection's inline format and keep it in sync".
 *
 * Every rich surface consumes this hook: the block/overlay `useInlineRegion`,
 * the composer's `RichTextToolbar`, and `EditorTableCell`. It subscribes to
 * document `selectionchange`, plus the gesture signals a surface needs, calls
 * the shared `readSelectionFormat` path, and stores the result with structural
 * equality so a no-op read cannot re-render a toolbar. All listeners are
 * removed when the hook unmounts or `enabled` turns false.
 */
export function useSelectionFormat({
  getEditor,
  enabled = true,
  signals = 'selection',
  element = null,
  onGesture,
  shouldSync,
  clearOnForeignEditable = false,
}: UseSelectionFormatOptions): SelectionFormatController {
  const [format, setFormat] = useState<SelectionFormat>(EMPTY_SELECTION_FORMAT);
  const getEditorRef = useRef(getEditor);
  getEditorRef.current = getEditor;
  const onGestureRef = useRef(onGesture);
  onGestureRef.current = onGesture;
  const shouldSyncRef = useRef(shouldSync);
  shouldSyncRef.current = shouldSync;
  const clearOnForeignEditableRef = useRef(clearOnForeignEditable);
  clearOnForeignEditableRef.current = clearOnForeignEditable;

  const readAndPublish = useCallback((editor: HTMLElement | null) => {
    const next = formatForEditor(editor, clearOnForeignEditableRef.current);
    setFormat((previous) => (selectionFormatEquals(previous, next) ? previous : next));
  }, []);

  const refresh = useCallback(
    (explicitEditor?: HTMLElement | null) => {
      const editor = explicitEditor === undefined ? getEditorRef.current() : explicitEditor;
      readAndPublish(editor);
    },
    [readAndPublish]
  );

  const syncFromSignal = useCallback(() => {
    const editor = getEditorRef.current();
    const gate = shouldSyncRef.current;
    if (gate && !gate(editor)) return;
    readAndPublish(editor);
  }, [readAndPublish]);

  /*
   * Every surface watches the document selection. The listener is attached
   * only while enabled and removed on cleanup, so a hidden/focused-out table
   * cell or unmounted composer never receives a late state update.
   */
  useEffect(() => {
    if (!enabled) return;
    const onChange = () => syncFromSignal();
    document.addEventListener('selectionchange', onChange);
    return () => document.removeEventListener('selectionchange', onChange);
  }, [enabled, syncFromSignal]);

  /*
   * The composer toolbar follows gestures wherever they happen (a list item
   * may take focus before the toolbar's next render), so capture-phase
   * document listeners own its mouseup/keyup/input signals.
   */
  useEffect(() => {
    if (!enabled || signals !== 'document') return;
    const onGestureEvent = () => {
      const editor = getEditorRef.current();
      if (editor) onGestureRef.current?.(editor);
      syncFromSignal();
    };
    document.addEventListener('mouseup', onGestureEvent, true);
    document.addEventListener('keyup', onGestureEvent, true);
    document.addEventListener('input', onGestureEvent, true);
    return () => {
      document.removeEventListener('mouseup', onGestureEvent, true);
      document.removeEventListener('keyup', onGestureEvent, true);
      document.removeEventListener('input', onGestureEvent, true);
    };
  }, [enabled, signals, syncFromSignal]);

  /*
   * An editable outside the React event tree (the overlay's page element or a
   * focused table cell) owns focus, keyup, mouseup and input signals. Capture
   * listeners on the document filter to the current editor at event time, so a
   * table cell or overlay element that appears or is replaced while the hook
   * stays enabled still receives its gestures without re-subscribing.
   */
  useEffect(() => {
    if (!enabled || signals !== 'element') return;
    const onElementGesture = (event: Event) => {
      const editor = getEditorRef.current();
      const target = element ?? editor;
      if (!target) return;
      const node = event.target;
      if (node !== target && !(node instanceof Node && target.contains(node))) return;
      onGestureRef.current?.(editor ?? target);
      syncFromSignal();
    };
    document.addEventListener('focus', onElementGesture, true);
    document.addEventListener('keyup', onElementGesture, true);
    document.addEventListener('mouseup', onElementGesture, true);
    document.addEventListener('input', onElementGesture, true);
    return () => {
      document.removeEventListener('focus', onElementGesture, true);
      document.removeEventListener('keyup', onElementGesture, true);
      document.removeEventListener('mouseup', onElementGesture, true);
      document.removeEventListener('input', onElementGesture, true);
    };
  }, [element, enabled, signals, syncFromSignal]);

  /*
   * Read once when a surface mounts or changes its target/active state, so the
   * toolbar opens on the selection that is already on screen. A lazy element
   * target (no `element` prop) waits until `getEditor()` resolves one.
   */
  useEffect(() => {
    if (!enabled) return;
    if (signals === 'element' && !element && !getEditorRef.current()) return;
    syncFromSignal();
  }, [element, enabled, signals, syncFromSignal]);

  return { format, refresh };
}
