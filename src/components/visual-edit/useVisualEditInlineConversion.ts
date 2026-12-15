'use client';

import { useCallback } from 'react';
import { toast } from 'sonner';
import {
  type Block,
  type ContentBlock,
  convertBlock,
  isTextualBlock,
  serializeBlocks,
  visualSlashBlockCommand,
} from '@/lib/blocks';
import { closeInlineEditElement, resolveBlockContentRoot } from './visual-edit-overlay-helpers';
import type { InlineEditSession } from './visual-edit-types';

export interface VisualEditInlineConversionScope {
  activeRegionId: string | null;
  blocksRef: { current: Block[] };
  inlineSessionRef: { current: InlineEditSession | null };
  setInlineSession: (session: InlineEditSession | null) => void;
  locate: (blockIndex: number) => HTMLElement | null;
  describeUnsaveableDocument: () => string | null;
  commitBlocks: (blocks: Block[], coalesceKey?: string | null) => void;
  persistBlocks: (blocks: Block[], message?: string) => Promise<{ success: boolean }>;
}

/**
 * Text inside a quote or callout is stored as the inline HTML the container
 * wraps; the renderer adds a lone `<p>` around it. Reading the `<p>`'s innerHTML
 * back instead of its wrapper keeps a live conversion from nesting one
 * paragraph inside another.
 */
function textualContentHtml(contentRoot: HTMLElement): string {
  const meaningful = [...contentRoot.childNodes].filter(
    (node) => node.nodeType !== Node.TEXT_NODE || (node.textContent ?? '').trim().length > 0
  );
  const only = meaningful.length === 1 ? meaningful[0] : null;
  if (only instanceof HTMLElement && only.tagName.toLowerCase() === 'p') {
    return only.innerHTML;
  }
  return contentRoot.innerHTML;
}

/**
 * A clean copy of a live content element, without the inline session's DOM
 * state. An active session sets `contenteditable` and `visual-inline-active`
 * on its element; reading the parent's `innerHTML` before closing would copy
 * those editor-only attributes into the saved block.
 */
function cleanContentCopy(element: HTMLElement): HTMLElement {
  const clone = element.cloneNode(true) as HTMLElement;
  const all = [clone, ...clone.querySelectorAll<HTMLElement>('*')];
  for (const node of all) {
    node.removeAttribute('contenteditable');
    node.classList.remove('visual-inline-active');
    if (node.getAttribute('class') === '') node.removeAttribute('class');
  }
  return clone;
}

function cleanContentHtml(element: HTMLElement): string {
  return cleanContentCopy(element).innerHTML;
}

/**
 * Read the block the inline session is editing, folding the live DOM edits into
 * the stored model before conversion.
 *
 * An inline pass only writes the DOM until commit, so converting from
 * `blocksRef.current[index]` would drop the sentence the author just typed.
 * The live element supplies the same content shape the commit path writes:
 * inline HTML for textual blocks, items for lists, text for code and the label
 * for a button. Returns null when the edit has no block-sized content root.
 */
function readLiveInlineBlock(
  block: ContentBlock,
  session: InlineEditSession,
  blockRoot: HTMLElement
): ContentBlock | null {
  if (block.type === 'unsupported') return null;
  if (blockRoot !== session.element && !blockRoot.contains(session.element)) return null;
  const contentRoot = resolveBlockContentRoot(session.element, blockRoot);
  if (!contentRoot) return null;

  if (block.type === 'bulletList' || block.type === 'orderedList') {
    const listRoot = blockRoot.matches('ul, ol')
      ? blockRoot
      : (contentRoot.closest('ul, ol') ?? blockRoot.closest('ul, ol'));
    if (!listRoot) return null;
    const items = Array.from(listRoot.children)
      .filter((child): child is HTMLLIElement => child.tagName.toLowerCase() === 'li')
      .map((item) => cleanContentHtml(item));
    return items.length > 0 ? { ...block, items } : null;
  }
  if (block.type === 'code') {
    return { ...block, text: cleanContentCopy(contentRoot).textContent ?? '' };
  }
  if (block.type === 'button') {
    const label = (session.element.textContent ?? contentRoot.textContent ?? '').trim();
    return { ...block, label: label || block.label };
  }
  if (isTextualBlock(block)) {
    return { ...block, html: textualContentHtml(cleanContentCopy(contentRoot)) };
  }
  return null;
}

/**
 * Convert the block currently being edited in place into another block type.
 *
 * The toolbar and slash menu used to wrap the live selection's DOM in a new
 * heading/blockquote/aside, or call `document.execCommand('formatBlock')`.
 * Those changes lived only in the page DOM: the block model still held the old
 * type, so saving serialized the old markup and the conversion disappeared on
 * refresh. This path turns the live content into the converted block model,
 * closes the inline session before the persist guard runs, writes through the
 * same acknowledged persist+rollback as every other section transform, and
 * keeps the author's uncommitted typing when a write fails.
 */
export function useVisualEditInlineConversion(scope: VisualEditInlineConversionScope) {
  const {
    activeRegionId,
    blocksRef,
    inlineSessionRef,
    setInlineSession,
    locate,
    describeUnsaveableDocument,
    commitBlocks,
    persistBlocks,
  } = scope;

  const convertInlineBlock = useCallback(
    async (command: string): Promise<boolean> => {
      const blockCommand = visualSlashBlockCommand(command);
      if (!blockCommand) return false;

      const session = inlineSessionRef.current;
      if (!session) return false;

      if (session.dataPointKey) {
        toast.info(
          'Text connected to a data point is saved as a data point, so it cannot be converted.'
        );
        return false;
      }
      if (session.copyRegionId && session.copyRegionId !== activeRegionId) {
        toast.info('Open this copy region to convert its text into another block type.');
        return false;
      }
      if (session.blockIndex === null) {
        toast.info('This text is not part of a saved block, so it cannot be converted.');
        return false;
      }

      const refusal = describeUnsaveableDocument();
      if (refusal) {
        toast.error(refusal);
        return false;
      }

      const index = session.blockIndex;
      const source = blocksRef.current[index];
      if (!source || source.type === 'row') {
        toast.info('This text is not part of a saved block, so it cannot be converted.');
        return false;
      }

      const blockRoot = locate(index);
      if (
        !blockRoot ||
        !session.element.isConnected ||
        (blockRoot !== session.element && !blockRoot.contains(session.element))
      ) {
        toast.info('The edited text is no longer attached to its block.');
        return false;
      }

      const liveSource = readLiveInlineBlock(source, session, blockRoot);
      if (!liveSource) {
        toast.info('Edit the text inside this section — the section frame is not a block.');
        return false;
      }

      const converted = convertBlock(
        liveSource,
        blockCommand.type,
        blockCommand.headingLevel ? { headingLevel: blockCommand.headingLevel } : undefined
      );
      const beforeBlocks = blocksRef.current;
      const baseBlocks = beforeBlocks.map((block, at) => (at === index ? liveSource : block));
      const nextBlocks = beforeBlocks.map((block, at) => (at === index ? converted : block));

      // Choosing the block's current type with no edits is a no-op; leave the
      // live inline session open instead of closing it for an unchanged page.
      if (serializeBlocks(nextBlocks) === serializeBlocks(beforeBlocks)) return false;

      closeInlineEditElement(session.element);
      inlineSessionRef.current = null;
      setInlineSession(null);

      commitBlocks(nextBlocks, null);
      const sameType = converted === liveSource;
      const result = await persistBlocks(
        nextBlocks,
        sameType ? 'Inline text saved' : `Section converted to ${blockCommand.type}`
      );
      if (!result.success) {
        // Roll back the conversion but keep the author's typed content in the
        // original block, matching the live DOM that was never rewritten.
        commitBlocks(baseBlocks, null);
        toast.error(
          sameType
            ? 'Inline text could not be synced with backend.'
            : 'Convert rolled back: could not sync with backend.'
        );
        return false;
      }
      return true;
    },
    [
      activeRegionId,
      blocksRef,
      commitBlocks,
      describeUnsaveableDocument,
      inlineSessionRef,
      locate,
      persistBlocks,
      setInlineSession,
    ]
  );

  return { convertInlineBlock };
}
