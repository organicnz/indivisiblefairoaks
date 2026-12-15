'use client';

import {
  type FocusEvent as ReactFocusEvent,
  type FormEvent as ReactFormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
  type Ref,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  editableForNode,
  focusRange,
  insertTextAtSelection,
  placeCaretAtEnd,
  rememberSelection,
  selectionRangeInEditor,
} from '@/lib/rich-text-dom';
import {
  EMPTY_SELECTION_FORMAT,
  readSelectionFormat,
  type SelectionFormat,
  selectionFormatEquals,
} from '@/lib/rich-text-format';
import { announceEditorProgrammaticEdit } from './editor-events';
import {
  applyInlineFormatCommand,
  type InlineFormatCommand,
  isBlockCommand,
  isInlineLinkDialogCommand,
} from './inline-commands';

type InlineRegionRootProps = {
  ref: (element: HTMLDivElement | null) => void;
  onFocusCapture: (event: ReactFocusEvent<HTMLElement>) => void;
  onKeyUpCapture: (event: ReactKeyboardEvent<HTMLElement>) => void;
  onMouseUpCapture: (event: ReactMouseEvent<HTMLElement>) => void;
  onInputCapture: (event: ReactFormEvent<HTMLElement>) => void;
};

type InlineRegionEditableProps = {
  contentEditable: true;
  suppressContentEditableWarning: true;
  role: 'textbox';
  'aria-multiline': true;
};

/**
 * What an inline editing surface hands its region.
 *
 * The region does not render the editable and does not own a value. It owns the
 * things every contentEditable surface kept reimplementing: which editable is
 * active, which range was last selected, restoring that range after a toolbar
 * or dialog takes focus, and applying an inline command to it. That is why it
 * is a bridge over existing DOM rather than another controlled input.
 */
export type EditorInlineRegionApi = {
  /** Attach to the container that holds this region's editable(s). */
  getRegionProps: () => InlineRegionRootProps;
  /** The shared contentEditable contract, so callers do not invent it. */
  getEditableProps: () => InlineRegionEditableProps;
  /**
   * Apply an inline command to the active editable and remembered range.
   * Link commands stay with the link surface and block-type commands with the
   * block model; this returns false for both.
   */
  apply: (command: InlineFormatCommand) => boolean;
  /**
   * Insert literal text (for example an emoji) at the active editable and
   * remembered range. A foreign selection is refused like `apply`.
   */
  insertText: (text: string) => boolean;
  /** Clone the range a toolbar or dialog is about to replace. */
  captureRange: () => Range | null;
  /** Restore a captured range and return focus to its editable. */
  restoreRange: (range: Range | null) => boolean;
  /** Focus the active editable and put the caret at the end of its content. */
  focusEnd: () => boolean;
  /**
   * The formatting the active editable's selection carries, read through the
   * shared `readSelectionFormat` path and kept in sync with selection and
   * command changes. Toolbars render pressed state from this, never from a
   * private DOM read.
   */
  format: SelectionFormat;
};

export type EditorInlineRegionHandle = EditorInlineRegionApi;

type UseInlineRegionOptions = {
  /**
   * An existing contentEditable root outside React, such as the in-page visual
   * overlay's element. When omitted, attach `getRegionProps().ref` to the
   * container instead.
   */
  element?: HTMLElement | null;
};

function editableWithin(root: HTMLElement | null, target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof HTMLElement)) return null;
  const editable = target.closest<HTMLElement>('[contenteditable="true"]');
  if (!editable) return null;
  if (root && editable !== root && !root.contains(editable)) return null;
  return editable;
}

/**
 * The inline-region lifecycle shared by block text regions and the in-page
 * overlay.
 *
 * A toolbar or dialog that takes focus can collapse or replace the live
 * selection. The region remembers the last range per editable through
 * `rich-text-dom`, restores it only when it still belongs to the region, and
 * then runs the shared range-based command vocabulary. A selection that starts
 * in another editable is refused rather than silently redirected into this
 * one.
 */
export function useInlineRegion({ element }: UseInlineRegionOptions = {}): EditorInlineRegionApi {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLElement | null>(null);
  const externalRef = useRef<HTMLElement | null>(null);
  externalRef.current = element ?? null;
  const [selectionFormat, setSelectionFormat] = useState<SelectionFormat>(EMPTY_SELECTION_FORMAT);

  const setContainer = useCallback((next: HTMLDivElement | null) => {
    containerRef.current = next;
    if (!next) activeRef.current = null;
  }, []);

  const getEditable = useCallback((): HTMLElement | null => {
    const external = externalRef.current;
    if (external) return external.isConnected ? external : null;

    const root = containerRef.current;
    if (!root) return null;
    const active = activeRef.current;
    if (active?.isConnected && (active === root || root.contains(active))) {
      return active;
    }

    /*
     * A pointer selection is a live range before the element has focus in
     * jsdom (and can be the only signal right after a programmatic selection),
     * so the live range is a stronger candidate than `document.activeElement`.
     * A range that crosses two editables yields the one it starts in; the
     * command path then refuses it as foreign rather than moving it.
     */
    const live = window.getSelection();
    if (live && live.rangeCount > 0) {
      const selected = editableForNode(live.getRangeAt(0).startContainer);
      if (selected && (selected === root || root.contains(selected))) return selected;
    }

    const focused = document.activeElement;
    return focused instanceof HTMLElement ? editableWithin(root, focused) : null;
  }, []);

  const syncSelectionFormat = useCallback(
    (explicitEditable?: HTMLElement | null) => {
      const editable = explicitEditable ?? getEditable();
      if (!editable) {
        setSelectionFormat((previous) =>
          selectionFormatEquals(previous, EMPTY_SELECTION_FORMAT)
            ? previous
            : EMPTY_SELECTION_FORMAT
        );
        return;
      }

      /*
       * A live selection in another editable belongs to that editor and must
       * clear this region's pressed state. An absent or collapsed selection
       * outside an editable (focus on a toolbar or dialog) still falls back to
       * the remembered range through `readSelectionFormat`.
       */
      const live = window.getSelection();
      if (live && live.rangeCount > 0) {
        const range = live.getRangeAt(0);
        const startEditable = editableForNode(range.startContainer);
        const endEditable = editableForNode(range.endContainer);
        if (
          (startEditable && startEditable !== editable) ||
          (endEditable && endEditable !== editable) ||
          (!range.collapsed && !editable.contains(range.commonAncestorContainer))
        ) {
          setSelectionFormat((previous) =>
            selectionFormatEquals(previous, EMPTY_SELECTION_FORMAT)
              ? previous
              : EMPTY_SELECTION_FORMAT
          );
          return;
        }
      }

      const next = readSelectionFormat(editable);
      setSelectionFormat((previous) => (selectionFormatEquals(previous, next) ? previous : next));
    },
    [getEditable]
  );

  /*
   * An in-page editable lives outside React, so no region prop records its
   * gestures. Listening here keeps the last caret in the same map the block
   * surfaces use, which is what lets a toolbar picker insert at the place the
   * author selected instead of appending at the end, and keeps the overlay
   * toolbar's pressed state on the same `readSelectionFormat` read.
   */
  useEffect(() => {
    if (!element) {
      syncSelectionFormat();
      return;
    }
    const remember = () => {
      rememberSelection(element);
      syncSelectionFormat();
    };
    element.addEventListener('focus', remember);
    element.addEventListener('keyup', remember);
    element.addEventListener('mouseup', remember);
    element.addEventListener('input', remember);
    syncSelectionFormat();
    return () => {
      element.removeEventListener('focus', remember);
      element.removeEventListener('keyup', remember);
      element.removeEventListener('mouseup', remember);
      element.removeEventListener('input', remember);
    };
  }, [element, syncSelectionFormat]);

  useEffect(() => {
    const sync = () => syncSelectionFormat();
    document.addEventListener('selectionchange', sync);
    return () => document.removeEventListener('selectionchange', sync);
  }, [syncSelectionFormat]);

  const rememberFrom = useCallback(
    (target: EventTarget | null) => {
      const editable = editableWithin(containerRef.current, target);
      if (!editable) return;
      activeRef.current = editable;
      rememberSelection(editable);
      syncSelectionFormat(editable);
    },
    [syncSelectionFormat]
  );

  const onFocusCapture = useCallback(
    (event: ReactFocusEvent<HTMLElement>) => rememberFrom(event.target),
    [rememberFrom]
  );
  const onKeyUpCapture = useCallback(
    (event: ReactKeyboardEvent<HTMLElement>) => rememberFrom(event.target),
    [rememberFrom]
  );
  const onMouseUpCapture = useCallback(
    (event: ReactMouseEvent<HTMLElement>) => rememberFrom(event.target),
    [rememberFrom]
  );
  const onInputCapture = useCallback(
    (event: ReactFormEvent<HTMLElement>) => rememberFrom(event.target),
    [rememberFrom]
  );

  const getRegionProps = useCallback(
    (): InlineRegionRootProps => ({
      ref: setContainer,
      onFocusCapture,
      onKeyUpCapture,
      onMouseUpCapture,
      onInputCapture,
    }),
    [onFocusCapture, onInputCapture, onKeyUpCapture, onMouseUpCapture, setContainer]
  );

  const getEditableProps = useCallback(
    (): InlineRegionEditableProps => ({
      contentEditable: true,
      suppressContentEditableWarning: true,
      role: 'textbox',
      'aria-multiline': true,
    }),
    []
  );

  const captureRange = useCallback((): Range | null => {
    const editable = getEditable();
    if (!editable) return null;
    activeRef.current = editable;
    const range = selectionRangeInEditor(editable);
    return range ? range.cloneRange() : null;
  }, [getEditable]);

  const restoreRange = useCallback(
    (range: Range | null): boolean => {
      const editable = getEditable();
      if (!editable || !range) return false;
      if (!editable.contains(range.startContainer) || !editable.contains(range.endContainer)) {
        return false;
      }
      try {
        focusRange(editable, range.cloneRange());
        syncSelectionFormat(editable);
        return true;
      } catch {
        return false;
      }
    },
    [getEditable, syncSelectionFormat]
  );

  const focusEnd = useCallback((): boolean => {
    const editable = getEditable();
    if (!editable) return false;
    activeRef.current = editable;
    placeCaretAtEnd(editable);
    syncSelectionFormat(editable);
    return true;
  }, [getEditable, syncSelectionFormat]);

  /**
   * The range a toolbar action may use. `selectionRangeInEditor` refuses a
   * live range that crosses the editable boundary or is a non-collapsed
   * selection in ordinary page text, so both commands and literal insertion
   * agree instead of treating a refused selection as a caret at the end.
   */
  const usableRange = useCallback((editable: HTMLElement): Range | null => {
    const range = selectionRangeInEditor(editable);
    if (!range) return null;

    const focused = document.activeElement;
    const focusedEditable =
      focused instanceof HTMLElement
        ? focused.closest<HTMLElement>('[contenteditable="true"]')
        : null;
    if (focusedEditable && focusedEditable !== editable) return null;

    const live = window.getSelection();
    const liveRange = live && live.rangeCount > 0 ? live.getRangeAt(0) : null;
    if (liveRange) {
      const startEditable = editableForNode(liveRange.startContainer);
      const endEditable = editableForNode(liveRange.endContainer);
      if (
        (startEditable && startEditable !== editable) ||
        (endEditable && endEditable !== editable)
      ) {
        return null;
      }
    }
    return range;
  }, []);

  const apply = useCallback(
    (command: InlineFormatCommand): boolean => {
      // The link dialog owns URL capture, validation and apply; the region must
      // not turn a link command into a silent no-op or a browser prompt.
      if (isInlineLinkDialogCommand(command)) return false;
      // A block-type command belongs to the block model; the surface that owns
      // the block converts it instead of rewriting the live element's tag.
      if (isBlockCommand(command)) return false;

      const editable = getEditable();
      if (!editable) return false;
      activeRef.current = editable;
      const range = usableRange(editable);
      if (!range) return false;

      const live = window.getSelection();
      const liveRange = live && live.rangeCount > 0 ? live.getRangeAt(0) : null;
      const focused = document.activeElement;
      const liveInside = liveRange !== null && editable.contains(liveRange.commonAncestorContainer);
      if (focused !== editable || !liveInside) {
        try {
          focusRange(editable, range.cloneRange());
        } catch {
          return false;
        }
      }

      // Every toolbar command is a discrete history action, not part of the
      // typing burst that preceded it.
      announceEditorProgrammaticEdit(editable);

      // Every inline command shares the Range engine with the visual composer.
      const changed = applyInlineFormatCommand(command, editable);
      if (!changed) return false;
      // A Range does not emit `input`. The block editor's DOM-to-model bridge
      // and the overlay's count both listen for it, so announce the mutation.
      editable.dispatchEvent(new Event('input', { bubbles: true }));
      rememberSelection(editable);
      syncSelectionFormat(editable);
      return true;
    },
    [getEditable, syncSelectionFormat, usableRange]
  );

  const insertText = useCallback(
    (text: string): boolean => {
      if (!text) return false;
      const editable = getEditable();
      if (!editable) return false;
      activeRef.current = editable;
      if (!usableRange(editable)) return false;

      // Announce before mutating the DOM so a surface with pending typing can
      // flush that burst before the insertion happens. The later `input` event
      // then carries the insertion as its own discrete undo step.
      announceEditorProgrammaticEdit(editable);
      if (!insertTextAtSelection(editable, text)) return false;
      // A Range does not emit `input`. The block editor's DOM-to-model bridge
      // and the overlay's count both listen for it, so the insertion must
      // announce the mutation it made.
      editable.dispatchEvent(new Event('input', { bubbles: true }));
      rememberSelection(editable);
      syncSelectionFormat(editable);
      return true;
    },
    [getEditable, syncSelectionFormat, usableRange]
  );

  return useMemo(
    () => ({
      getRegionProps,
      getEditableProps,
      apply,
      insertText,
      captureRange,
      restoreRange,
      focusEnd,
      format: selectionFormat,
    }),
    [
      apply,
      captureRange,
      focusEnd,
      getEditableProps,
      getRegionProps,
      insertText,
      restoreRange,
      selectionFormat,
    ]
  );
}

type EditorInlineRegionProps = {
  children: (region: EditorInlineRegionApi) => ReactNode;
  ref?: Ref<EditorInlineRegionHandle>;
};

/**
 * The inline-region composition surface for the editor family.
 *
 * It renders no wrapper: the caller attaches `getRegionProps()` to the DOM it
 * already owns, and `getEditableProps()` to the contentEditable itself. That
 * keeps block visuals and the in-page DOM exactly as they were while moving
 * selection, focus and command ownership into one place.
 */
export function EditorInlineRegion({ children, ref }: EditorInlineRegionProps) {
  const region = useInlineRegion();
  useImperativeHandle(ref, () => region, [region]);
  return <>{children(region)}</>;
}
