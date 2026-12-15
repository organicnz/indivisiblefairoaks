'use client';

import { type ClipboardEvent, type RefObject, useCallback } from 'react';
import {
  type Block,
  isTextualBlock,
  nextBlockId,
  pasteBlocksFromClipboard,
  stripTags,
} from '@/lib/blocks';
import {
  inlinePasteHtml,
  insertHtmlAtSelection,
  rangeAtEnd,
  selectionRangeInEditor,
} from '@/lib/rich-text-dom';
import { listItemHtml } from './list-dom';

export interface BlockPasteOptions {
  /** Run a structural change against the live document, with an undo intent. */
  structural: (build: (current: Block[]) => Block[], intent?: string | null) => Block[];
  /** Patch one block; the list item commit uses it. */
  update: (id: string, patch: Partial<Block>, intent?: string | null) => void;
  pendingFocus: RefObject<string | null>;
  domHtml: RefObject<Map<string, string>>;
  scheduleUpdate: (block: Block, html: string, intent?: string | null) => void;
}

export interface BlockPaste {
  /** Send one editable's current HTML to the model unless it is unchanged. */
  commitEditorHtml: (block: Block, html: string, intent?: string | null) => void;
  handlePaste: (
    event: ClipboardEvent<HTMLElement>,
    block: Block,
    index: number,
    itemIndex?: number
  ) => void;
}

function hasText(value: string): boolean {
  return (
    stripTags(value)
      .replace(/\u00a0/g, ' ')
      .trim().length > 0
  );
}

/**
 * The HTML after the caret, removed from the editable.
 *
 * A structural paste replaces the block, so the words to the right of the
 * caret have to move to a new block. The Range is the only honest source:
 * extraction keeps the inline ancestors of both sides, so `<strong>ab</strong>`
 * split after the first letter stays bold on both sides instead of losing the
 * mark on one.
 */
function takeTrailingHtml(editor: HTMLElement): { before: string; after: string } {
  const live = selectionRangeInEditor(editor) ?? rangeAtEnd(editor);
  // A paste replaces the selection; keeping it would resurrect the words.
  live.deleteContents();
  const startNode = live.startContainer;
  if (startNode !== editor && !editor.contains(startNode)) {
    return { before: editor.innerHTML, after: '' };
  }

  const trailing = document.createRange();
  trailing.selectNodeContents(editor);
  trailing.setStart(startNode, live.startOffset);
  const holder = document.createElement('div');
  holder.appendChild(trailing.extractContents());
  return { before: editor.innerHTML, after: holder.innerHTML };
}

/**
 * The clipboard path, shared by every block that holds inline HTML.
 *
 * The default contentEditable paste inserts clipboard markup directly, so a
 * paragraph from a word processor lands as `<p><div>…</div></p>`, and a copied
 * heading arrives inside the block the author pasted into. This hook converts
 * first: a paragraph target splits into real blocks, while a heading, quote,
 * callout or list item — each one inline run — receives flattened, sanitized
 * HTML. `preventDefault` runs only when the paste is handled, so an unusual
 * clipboard still gets the browser's own behavior.
 *
 * The conversion itself lives in `src/lib/blocks/paste.ts`, which is also the
 * sanitizer boundary. This hook owns the DOM split, the model transition and
 * the caret.
 */
export function useBlockPaste({
  structural,
  update,
  pendingFocus,
  domHtml,
  scheduleUpdate,
}: BlockPasteOptions): BlockPaste {
  const commitEditorHtml = useCallback(
    (block: Block, html: string, intent?: string | null) => {
      if (domHtml.current.get(block.id) === html) return;
      domHtml.current.set(block.id, html);
      scheduleUpdate(block, html, intent);
    },
    [domHtml, scheduleUpdate]
  );

  const handlePaste = useCallback(
    (event: ClipboardEvent<HTMLElement>, block: Block, _index: number, itemIndex?: number) => {
      const clipboard = event.clipboardData;
      if (!clipboard) return;
      const html = clipboard.getData('text/html');
      const text = clipboard.getData('text/plain');
      if (!html && !text) return;

      const target = event.currentTarget;

      if (itemIndex !== undefined || block.type !== 'paragraph') {
        const safe = inlinePasteHtml(target, { html, text });
        if (!hasText(safe)) return;

        event.preventDefault();
        if (!insertHtmlAtSelection(target, safe)) return;

        if (itemIndex !== undefined) {
          const listRoot = target.parentElement;
          if (!listRoot) return;
          update(
            block.id,
            { items: listItemHtml(listRoot) } as Partial<Block>,
            `type:item:${block.id}:${itemIndex}`
          );
          return;
        }
        commitEditorHtml(block, target.innerHTML);
        return;
      }

      const pasted = pasteBlocksFromClipboard(html, text);
      if (pasted.length === 0) return;

      // One paragraph is an insertion, not a structural change: the text
      // becomes part of the paragraph the author is already in and the caret
      // keeps its place. The shared helper also applies the link rule at the
      // caret, so a paste inside a link cannot nest a second anchor.
      if (pasted.length === 1 && pasted[0].type === 'paragraph') {
        const safe = inlinePasteHtml(target, { html, text });
        if (!hasText(safe)) return;
        event.preventDefault();
        if (insertHtmlAtSelection(target, safe)) {
          commitEditorHtml(block, target.innerHTML);
        }
        return;
      }

      event.preventDefault();
      const { before, after } = takeTrailingHtml(target);
      const keepTarget = hasText(before);
      const trailing: Block[] = hasText(after)
        ? [{ id: nextBlockId(), type: 'paragraph', html: after }]
        : [];

      /*
       * A paste can end in a block with no caret: a divider, image, table,
       * button, code block or list. Leaving focus on `body` makes the next
       * keystroke vanish, so add one empty paragraph and focus that instead.
       * An empty paragraph is not part of the saved document; it is the place
       * the author continues writing.
       */
      const caretParagraph: Block[] =
        trailing.length === 0 && !isTextualBlock(pasted[pasted.length - 1])
          ? [{ id: nextBlockId(), type: 'paragraph', html: '' }]
          : [];
      const focusTarget = trailing[0] ?? caretParagraph[0] ?? pasted[pasted.length - 1];

      structural((current) => {
        const targetIndex = current.findIndex((candidate) => candidate.id === block.id);
        if (targetIndex === -1) return current;
        const currentTarget = current[targetIndex];
        if (currentTarget.type !== 'paragraph') return current;
        const next = [...current];
        next.splice(
          targetIndex,
          1,
          ...(keepTarget ? [{ ...currentTarget, html: before }] : []),
          ...pasted,
          ...caretParagraph,
          ...trailing
        );
        return next;
      }, null);

      if (keepTarget) domHtml.current.set(block.id, before);
      pendingFocus.current = focusTarget.id;
    },
    [commitEditorHtml, domHtml, pendingFocus, structural, update]
  );

  return { commitEditorHtml, handlePaste };
}
