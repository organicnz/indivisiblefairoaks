'use client';

import { type RefObject, useId, useMemo, useRef, useState } from 'react';
import { countPersistedGraphemes } from '@/lib/editor/graphemes';

export type EditorElement = HTMLTextAreaElement | HTMLInputElement;
export type EditorSelection = { start: number; end: number };

type UseEditorSurfaceOptions<E extends EditorElement> = {
  value: string;
  onChange: (next: string) => void;
  maxGraphemes?: number;
  id?: string;
  idPrefix: string;
  elementRef: RefObject<E | null>;
  /** Bump to clear a refusal after an external replacement (generated copy, tidy). */
  noticeKey?: number;
  /** Measure this transformed text (for markup-stripped fields), not the raw value. */
  measure?: (value: string) => string;
};

/**
 * The one implementation of the plain/email editing contract.
 *
 * `Editor.Root` uses it with a textarea and `Editor.Field` with an input. The
 * surfaces differ in markup, not rules: grapheme-aware refusal, no truncation,
 * selection preservation, caret restoration, and one accessible notice.
 */
export function useEditorSurface<E extends EditorElement>({
  value,
  onChange,
  maxGraphemes,
  id,
  idPrefix,
  elementRef,
  noticeKey = 0,
  measure,
}: UseEditorSurfaceOptions<E>) {
  const generatedId = useId();
  const editorId = id ?? `${idPrefix}-${generatedId}`;
  const limitNoticeId = `${editorId}-limit`;
  const [limitNotice, setLimitNotice] = useState<string | null>(null);
  const [noticeScope, setNoticeScope] = useState({ value, maxGraphemes, noticeKey });
  const selectionRef = useRef<EditorSelection>({ start: 0, end: 0 });
  const selectionCapturedRef = useRef(false);
  const lastCommittedRef = useRef<string | null>(null);
  const count = useMemo(
    () => countPersistedGraphemes(measure ? measure(value) : value),
    [measure, value]
  );

  // Adjust during render (React's derived-state pattern) so an old refusal is
  // gone before an externally replaced value paints. A noticeKey lets a
  // non-typing action (generated copy, tidy) clear a refusal as well.
  if (
    noticeScope.value !== value ||
    noticeScope.maxGraphemes !== maxGraphemes ||
    noticeScope.noticeKey !== noticeKey
  ) {
    const externalReplacement =
      (noticeScope.value !== value && lastCommittedRef.current !== value) ||
      noticeScope.noticeKey !== noticeKey;
    if (externalReplacement) {
      // Generated copy, a reloaded row or an external replacement bypasses
      // `commit`; the old caret no longer points into the new value.
      selectionRef.current = { start: 0, end: 0 };
      selectionCapturedRef.current = false;
    }
    setNoticeScope({ value, maxGraphemes, noticeKey });
    setLimitNotice(null);
  }

  const commit = (next: string): boolean => {
    const nextCount = countPersistedGraphemes(measure ? measure(next) : next);
    if (maxGraphemes !== undefined && nextCount > maxGraphemes && nextCount > count) {
      setLimitNotice(
        `That edit would be ${nextCount} characters. The limit is ${maxGraphemes}. Shorten the text first.`
      );
      const element = elementRef.current;
      const selection = selectionRef.current;
      queueMicrotask(() => {
        if (!element) return;
        const start = Math.min(selection.start, value.length);
        const end = Math.min(selection.end, value.length);
        element.setSelectionRange(start, end);
      });
      return false;
    }
    setLimitNotice(null);
    lastCommittedRef.current = next;
    onChange(next);
    return true;
  };

  const captureSelection = (element: E) => {
    selectionRef.current = {
      start: element.selectionStart ?? 0,
      end: element.selectionEnd ?? 0,
    };
    selectionCapturedRef.current = true;
  };

  const insertEmoji = (emoji: string): boolean => {
    const element = elementRef.current;
    if (!element) return false;

    const active = document.activeElement === element;
    const selection = selectionCapturedRef.current
      ? selectionRef.current
      : active
        ? {
            start: element.selectionStart ?? value.length,
            end: element.selectionEnd ?? value.length,
          }
        : // A toolbar click can happen before the editor has ever been focused.
          // Appending is the least surprising behavior; inserting at UTF-16 0
          // would silently prepend to a prefilled bulletin.
          { start: value.length, end: value.length };

    const next = `${value.slice(0, selection.start)}${emoji}${value.slice(selection.end)}`;
    if (!commit(next)) {
      // Keep the refusal visible and return focus to the editor. Focus after
      // `commit` restores the caret, so the focus handler records the restored
      // selection rather than the picker button's position. The picker treats
      // `false` as transactional and does not record recents.
      queueMicrotask(() => element.focus());
      return false;
    }

    element.focus();
    // Set the DOM value as well as the controlled prop so the caret has room
    // before React paints. The rendered value is the same next render.
    element.value = next;
    const caret = selection.start + emoji.length;
    element.setSelectionRange(caret, caret);
    selectionRef.current = { start: caret, end: caret };
    selectionCapturedRef.current = true;
    return true;
  };

  return {
    editorId,
    limitNoticeId,
    count,
    limitNotice,
    commit,
    insertEmoji,
    captureSelection,
  };
}
