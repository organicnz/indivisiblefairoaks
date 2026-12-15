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
} from 'react';
import {
  editableForNode,
  focusRange,
  insertTextAtSelection,
  placeCaretAtEnd,
  rememberSelection,
  selectionRangeInEditor,
} from '@/lib/rich-text-dom';
import { applyInlineFormat, isInlineTagCommand } from '@/lib/rich-text-format';
import { announceEditorProgrammaticEdit } from './editor-events';
import { applyInlineFormatCommand, type InlineFormatCommand } from './inline-commands';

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
   * Link commands stay with the link surface; this returns false for them.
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
 * `execCommand` acts on the live selection, and every toolbar and dialog that
 * takes focus can collapse or replace that selection. The region remembers the
 * last range per editable through `rich-text-dom`, restores it only when it
 * still belongs to the region, and then runs the shared command vocabulary.
 * A selection that starts in another editable is refused rather than silently
 * redirected into this one.
 */
export function useInlineRegion({ element }: UseInlineRegionOptions = {}): EditorInlineRegionApi {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeRef = useRef<HTMLElement | null>(null);
  const externalRef = useRef<HTMLElement | null>(null);
  externalRef.current = element ?? null;

  /*
   * An in-page editable lives outside React, so no region prop records its
   * gestures. Listening here keeps the last caret in the same map the block
   * surfaces use, which is what lets a toolbar picker insert at the place the
   * author selected instead of appending at the end.
   */
  useEffect(() => {
    if (!element) return;
    const remember = () => rememberSelection(element);
    element.addEventListener('focus', remember);
    element.addEventListener('keyup', remember);
    element.addEventListener('mouseup', remember);
    element.addEventListener('input', remember);
    return () => {
      element.removeEventListener('focus', remember);
      element.removeEventListener('keyup', remember);
      element.removeEventListener('mouseup', remember);
      element.removeEventListener('input', remember);
    };
  }, [element]);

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

  const rememberFrom = useCallback((target: EventTarget | null) => {
    const editable = editableWithin(containerRef.current, target);
    if (!editable) return;
    activeRef.current = editable;
    rememberSelection(editable);
  }, []);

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
        return true;
      } catch {
        return false;
      }
    },
    [getEditable]
  );

  const focusEnd = useCallback((): boolean => {
    const editable = getEditable();
    if (!editable) return false;
    activeRef.current = editable;
    placeCaretAtEnd(editable);
    return true;
  }, [getEditable]);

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
      if (command === 'link' || command === 'editLink') return false;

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

      // Marks share the Range engine with the visual composer; only structural
      // commands fall back to `execCommand`.
      if (isInlineTagCommand(command)) {
        applyInlineFormat(editable, command);
        // `execCommand` used to emit `input` as a side effect; a Range does not.
        // The block editor's DOM-to-model bridge and the overlay's count both
        // listen for it, so the command must announce the mutation it made.
        editable.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        applyInlineFormatCommand(command);
      }
      rememberSelection(editable);
      return true;
    },
    [getEditable, usableRange]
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
      // A Range does not emit `input` like `execCommand` did. The block editor's
      // DOM-to-model bridge and the overlay's count both listen for it, so the
      // insertion must announce the mutation it made.
      editable.dispatchEvent(new Event('input', { bubbles: true }));
      rememberSelection(editable);
      return true;
    },
    [getEditable, usableRange]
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
    }),
    [apply, captureRange, focusEnd, getEditableProps, getRegionProps, insertText, restoreRange]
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
