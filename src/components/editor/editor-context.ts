'use client';

import { createContext, type RefObject, useContext } from 'react';

/** Plain prose and outbound email both stay plain text; the mode is semantic. */
export type EditorVariant = 'plain' | 'email';

/** The toolbar actions a mode exposes. Plain modes never offer rich marks. */
export type EditorFeature = 'emoji' | 'count';

export type EditorContextValue = {
  id: string;
  value: string;
  variant: EditorVariant;
  count: number;
  maxGraphemes?: number;
  limitNotice: string | null;
  limitNoticeId: string;
  disabled: boolean;
  /** The rendered textarea; the root keeps the caret and insertion target. */
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  /** Apply a next value, refusing an over-limit insertion without truncating. */
  commit: (next: string) => boolean;
  /** Replace the whole value (generated copy, tidy) through the same rules. */
  replace: (next: string) => boolean;
  /** Insert at the preserved selection; false means the limit refused it. */
  insertEmoji: (emoji: string) => boolean;
  /** Remember the caret/selection before a toolbar button can take focus. */
  captureSelection: (element: HTMLTextAreaElement) => void;
};

export const EditorContext = createContext<EditorContextValue | null>(null);

export function useEditorContext(): EditorContextValue {
  const context = useContext(EditorContext);
  if (!context) {
    throw new Error('Editor.Toolbar and Editor.Content must be rendered inside Editor.Root.');
  }
  return context;
}
