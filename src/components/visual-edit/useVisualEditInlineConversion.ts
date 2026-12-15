'use client';

import { useCallback } from 'react';
import { toast } from 'sonner';
import { type BlockCommandId, findBlockCommand } from '@/components/editor/inline-commands';
import { type Block, convertBlock, serializeBlocks } from '@/lib/blocks';
import { closeInlineEditElement, readLiveInlineBlock } from './visual-edit-overlay-helpers';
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
    async (command: BlockCommandId): Promise<boolean> => {
      const blockCommand = findBlockCommand(command);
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

      const liveSource = readLiveInlineBlock(source, session.element, blockRoot);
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
