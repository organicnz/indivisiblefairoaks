'use client';

import { useCallback } from 'react';
import { toast } from 'sonner';
import type { Block } from '@/lib/blocks';
import { dataPointGroup } from '@/lib/data-point-groups';
import { saveDataPoint } from '@/lib/queries/civic-client';
import type { WriteToBlockArgs, WriteToCopyRegionArgs } from './useBlockWriter';
import { readInlineListItems, resolveBlockContentRoot } from './visual-edit-overlay-helpers';
import type { InlineEditSession } from './visual-edit-types';

export interface InlineEditCommitOptions {
  /** Why the saved document cannot accept a write right now, if it cannot. */
  documentReadRefusal: () => string | null;
  /** Why a page-level edit has no savable document, if it has none. */
  describeUnsaveableDocument: () => string | null;
  /** Resolve a block index to its rendered element. */
  locate: (blockIndex: number) => HTMLElement | null;
  /** The live block list, read at commit time rather than at render time. */
  blocksRef: { current: Block[] };
  writeToBlock: (args: WriteToBlockArgs) => Promise<boolean>;
  writeToCopyRegion: (args: WriteToCopyRegionArgs) => Promise<boolean>;
  router: { refresh: () => void };
  setSavingBackend: (saving: boolean) => void;
  inlineSessionRef: { current: InlineEditSession | null };
  setInlineSession: (session: InlineEditSession | null) => void;
}

export interface InlineEditCommitApi {
  commitInlineEdit: (session: InlineEditSession) => Promise<void>;
  cancelInlineEdit: (session: InlineEditSession) => void;
}

/**
 * Commit or cancel an in-place text edit.
 *
 * The session owns a live DOM element, so this hook is the one place that
 * closes `contentEditable`, restores the original markup on cancel, and picks
 * the write shape: a data point, a copy region, or one block's content.
 */
export function useInlineEditCommit({
  documentReadRefusal,
  describeUnsaveableDocument,
  locate,
  blocksRef,
  writeToBlock,
  writeToCopyRegion,
  router,
  setSavingBackend,
  inlineSessionRef,
  setInlineSession,
}: InlineEditCommitOptions): InlineEditCommitApi {
  const cancelInlineEdit = useCallback(
    (session: InlineEditSession) => {
      session.element.contentEditable = 'false';
      session.element.classList.remove('visual-inline-active');
      session.element.innerHTML = session.initialHtml;
      inlineSessionRef.current = null;
      setInlineSession(null);
      toast.info('Changes cancelled');
    },
    [inlineSessionRef, setInlineSession]
  );

  const commitInlineEdit = useCallback(
    async (session: InlineEditSession) => {
      const { element, initialHtml, dataPointKey, copyRegionId, blockIndex } = session;
      /*
       * Close the session before the refusal check leaves. A blocked commit is
       * still a finished edit: leaving contentEditable on would let the next
       * keystroke mutate a canvas the operator has been told is not writable.
       */
      const refusal = documentReadRefusal();
      if (refusal) {
        element.contentEditable = 'false';
        element.classList.remove('visual-inline-active');
        element.innerHTML = initialHtml;
        inlineSessionRef.current = null;
        setInlineSession(null);
        toast.error(refusal);
        return;
      }
      element.contentEditable = 'false';
      element.classList.remove('visual-inline-active');
      // Clear the ref synchronously, not only on the next render: the save path
      // below reaches `handlePersistBlocks`, whose open-inline guard must not
      // mistake this commit for a still-open session.
      inlineSessionRef.current = null;
      setInlineSession(null);

      const updatedHtml = element.innerHTML;
      /*
       * `innerHTML` serializes an element's children, so when the session's
       * element is the <a> itself, changing its href does not change
       * `updatedHtml` at all. The href comparison is what makes a link-only
       * edit visible; without it the early return below silently drops it.
       */
      const anchorInElement =
        element.tagName === 'A' ? (element as HTMLAnchorElement) : element.querySelector('a');
      const hrefChanged = Boolean(
        anchorInElement && session.href !== null && anchorInElement.href !== session.href
      );

      if (updatedHtml === initialHtml && !hrefChanged) {
        return;
      }

      if (dataPointKey) {
        setSavingBackend(true);
        try {
          const textVal = element.textContent?.trim() || '';
          const groupName = dataPointGroup(dataPointKey);
          const res = await saveDataPoint({
            key: dataPointKey,
            value: textVal,
            group_name: groupName,
            label: dataPointKey,
          });
          if (res.success) {
            toast.success(`Data point "${dataPointKey}" saved to database`);
            window.dispatchEvent(
              new CustomEvent('data-point-saved', {
                detail: { key: dataPointKey, value: textVal },
              })
            );
            router.refresh();
          } else {
            toast.error(res.error || 'Failed to save data point');
            element.innerHTML = initialHtml;
          }
        } catch {
          toast.error('Failed to save changes');
          element.innerHTML = initialHtml;
        } finally {
          setSavingBackend(false);
        }
        return;
      }

      if (copyRegionId) {
        await writeToCopyRegion({
          copyRegionId,
          successMessage: `Region "${copyRegionId}" updated and published`,
          errorMessage: 'Failed to save copy region',
          onRollback: () => {
            element.innerHTML = initialHtml;
          },
        });
        return;
      }

      /*
       * The session element is often a CHILD of the block's rendered element —
       * a link inside a paragraph, a span inside a callout. `element.innerHTML`
       * is then only that fragment, and persisting it as the block's `html`
       * would replace the whole paragraph with the link's text. The block's own
       * root is what the model stores, so read the HTML from there whenever the
       * session element sits inside it.
       */
      const blockRoot = blockIndex !== null ? locate(blockIndex) : null;
      /*
       * A block with no block-sized content root cannot be written without
       * capturing its layout wrapper — the section on a coded page. Roll the
       * edit back and say so instead of persisting a whole section as one
       * block's content.
       */
      const contentRoot = resolveBlockContentRoot(element, blockRoot);
      if (blockIndex !== null && !contentRoot) {
        element.innerHTML = initialHtml;
        toast.info('Edit the text inside this section — the section frame is not a block.');
        return;
      }
      /*
       * Roll back a page-level edit that has no document to be saved into.
       * The guard inside `handlePersistBlocks` would stop the request, but the
       * typed text is already in the live DOM; leaving it there shows a change
       * that will disappear on the next load.
       */
      if (blockIndex !== null) {
        const lateRefusal = describeUnsaveableDocument();
        if (lateRefusal) {
          element.innerHTML = initialHtml;
          toast.error(lateRefusal);
          return;
        }
      }
      const blockHtml = contentRoot ? contentRoot.innerHTML : updatedHtml;

      if (hrefChanged && anchorInElement) {
        if (blockIndex !== null && blocksRef.current[blockIndex]?.type === 'button') {
          await writeToBlock({
            blockIndex,
            blocks: blocksRef.current,
            successMessage: 'Button link saved to backend',
            mutate: (target) => {
              if (target.type === 'button') {
                return {
                  ...target,
                  label: element.textContent?.trim() || target.label,
                  href: anchorInElement.getAttribute('href') || target.href,
                };
              }
              return undefined;
            },
          });
          return;
        }
        const targetBlock = blockIndex !== null ? blocksRef.current[blockIndex] : undefined;

        if (targetBlock?.type === 'bulletList' || targetBlock?.type === 'orderedList') {
          const items = readInlineListItems(blockRoot, contentRoot);
          if (!items) {
            element.innerHTML = initialHtml;
            toast.error('This list could not be read, so the link edit was not saved.');
            return;
          }
          await writeToBlock({
            blockIndex: blockIndex as number,
            blocks: blocksRef.current,
            successMessage: 'List saved to backend',
            mutate: (target) =>
              target.type === 'bulletList' || target.type === 'orderedList'
                ? { ...target, items }
                : undefined,
          });
          return;
        }

        if (targetBlock?.type === 'code') {
          await writeToBlock({
            blockIndex: blockIndex as number,
            blocks: blocksRef.current,
            successMessage: 'Code block saved to backend',
            mutate: (target) =>
              target.type === 'code'
                ? { ...target, text: contentRoot?.textContent ?? '' }
                : undefined,
          });
          return;
        }

        if (targetBlock) {
          await writeToBlock({
            blockIndex: blockIndex as number,
            blocks: blocksRef.current,
            successMessage: 'Link saved to backend',
            mutate: (target) => {
              if (
                target.type === 'heading' ||
                target.type === 'paragraph' ||
                target.type === 'quote' ||
                target.type === 'callout'
              ) {
                return { ...target, html: blockHtml };
              }
              return undefined;
            },
          });
          return;
        }
        /*
         * A header or footer link can be selected by the click layer, but it
         * is not part of the saved block document. Do not claim it was saved:
         * the page will render the old destination again on the next load.
         */
        element.innerHTML = initialHtml;
        if (element.tagName === 'A' && session.href !== null) {
          (element as HTMLAnchorElement).href = session.href;
        }
        toast.error('This link is outside the saved page document, so it cannot be saved.');
        return;
      }

      const targetBlock = blockIndex !== null ? blocksRef.current[blockIndex] : undefined;

      if (targetBlock?.type === 'bulletList' || targetBlock?.type === 'orderedList') {
        const items = readInlineListItems(blockRoot, contentRoot);
        if (!items) {
          element.innerHTML = initialHtml;
          toast.error('This list could not be read, so the edit was not saved.');
          return;
        }
        await writeToBlock({
          blockIndex: blockIndex as number,
          blocks: blocksRef.current,
          successMessage: 'List saved to backend',
          mutate: (target) =>
            target.type === 'bulletList' || target.type === 'orderedList'
              ? { ...target, items }
              : undefined,
        });
        return;
      }

      if (targetBlock?.type === 'code') {
        await writeToBlock({
          blockIndex: blockIndex as number,
          blocks: blocksRef.current,
          successMessage: 'Code block saved to backend',
          mutate: (target) =>
            target.type === 'code'
              ? { ...target, text: contentRoot?.textContent ?? '' }
              : undefined,
        });
        return;
      }

      if (targetBlock) {
        await writeToBlock({
          blockIndex: blockIndex as number,
          blocks: blocksRef.current,
          successMessage: 'Section saved to backend',
          mutate: (target) => {
            if (
              target.type === 'heading' ||
              target.type === 'paragraph' ||
              target.type === 'quote' ||
              target.type === 'callout'
            ) {
              return { ...target, html: blockHtml };
            }
            if (target.type === 'button') {
              return { ...target, label: element.textContent?.trim() || target.label };
            }
            return undefined;
          },
        });
        return;
      }

      /*
       * The click layer can reach header and footer copy, but those elements
       * are not represented in the saved block document. Revert the DOM and
       * say so rather than reporting a success that the next render erases.
       */
      element.innerHTML = initialHtml;
      toast.error('This text is outside the saved page document, so it cannot be saved.');
    },
    [
      blocksRef,
      describeUnsaveableDocument,
      documentReadRefusal,
      inlineSessionRef,
      locate,
      router,
      setInlineSession,
      setSavingBackend,
      writeToBlock,
      writeToCopyRegion,
    ]
  );

  return { commitInlineEdit, cancelInlineEdit };
}
