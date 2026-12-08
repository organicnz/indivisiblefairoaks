'use client';

import {
  type ReactNode,
  type Ref,
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { type Block, isTransient, parseHtml, serializeBlocks } from '@/lib/blocks';

/**
 * One block-document transition.
 *
 * `intent` is the undo grouping key from the editing surface: a string
 * coalesces consecutive changes of the same run, `null` makes this change its
 * own step. It stays `null` unless the surface supplies one.
 */
export type EditorDocumentChange = {
  blocks: Block[];
  html: string;
  intent: string | null;
};

/** What the document hands its editing surface. */
export type EditorDocumentApi = {
  blocks: Block[];
  /** Replace the whole document. Serialization is the document's job. */
  update: (blocks: Block[], intent?: string | null) => void;
};

export interface EditorDocumentHandle {
  /** The live block model. Read-only: mutate through `update` or `replaceHtml`. */
  getBlocks: () => readonly Block[];
  /** The current document serialized in the persisted HTML shape. */
  getHtml: () => string;
  /**
   * Load a document from outside the editing surface — undo, redo, draft
   * recovery or a revision restore. Returns the canonical HTML the caller
   * should keep as its persisted snapshot.
   */
  replaceHtml: (html: string) => string;
  /** True while the document is only the placeholder paragraph. */
  isTransient: () => boolean;
}

type EditorDocumentProps = {
  /**
   * The document to load on mount. Later changes arrive through `update` (from
   * the editing surface) or `replaceHtml` (from outside it); this prop is not a
   * controlled value and re-rendering it does not reset the editor.
   */
  initialHtml: string;
  onChange: (change: EditorDocumentChange) => void;
  children: (document: EditorDocumentApi) => ReactNode;
  ref?: Ref<EditorDocumentHandle>;
};

/**
 * Parse stored HTML into the editor's canonical persisted shape.
 *
 * The block model is a view over `content.body`, not a second storage format.
 * Keeping the canonicalization here means the document's initial snapshot, an
 * external replacement and the editing surface all serialize through the same
 * function.
 */
export function canonicalDocumentHtml(html: string): string {
  return serializeBlocks(parseHtml(html));
}

/**
 * The block-document composition surface.
 *
 * It owns the list of blocks, their order, and the read/serialize boundary;
 * `BlockEditor` remains the editing surface for one block. Structural commands
 * (insert, delete, reorder, convert) still originate there, but they produce a
 * complete next document, and this component is what commits it. That keeps the
 * persisted HTML and the model in one place instead of making every caller
 * remember to serialize.
 *
 * The content editor keeps `body` as its persisted snapshot for autosave,
 * dirty-state and revisions. That is deliberate: `body` is the column the
 * server stores, while blocks are ephemeral view state. The document is the
 * only thing that converts between them.
 */
export function EditorDocument({ initialHtml, onChange, children, ref }: EditorDocumentProps) {
  const [blocks, setBlocks] = useState<Block[]>(() => parseHtml(initialHtml));
  /**
   * The handle methods and a debounced editing surface can outlive the render
   * that created them. The ref is advanced before React state so a structural
   * command that follows a pending keystroke reads the same document the user
   * sees.
   */
  const liveBlocks = useRef<Block[]>(blocks);

  const update = useCallback(
    (next: Block[], intent: string | null = null) => {
      liveBlocks.current = next;
      setBlocks(next);
      onChange({ blocks: next, html: serializeBlocks(next), intent });
    },
    [onChange]
  );

  const replaceHtml = useCallback((html: string): string => {
    const next = parseHtml(html);
    const canonical = serializeBlocks(next);
    liveBlocks.current = next;
    setBlocks(next);
    return canonical;
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      getBlocks: () => liveBlocks.current,
      getHtml: () => serializeBlocks(liveBlocks.current),
      replaceHtml,
      isTransient: () => {
        const current = liveBlocks.current;
        return current.length === 1 && isTransient(current[0]);
      },
    }),
    [replaceHtml]
  );

  return <>{children({ blocks, update })}</>;
}
