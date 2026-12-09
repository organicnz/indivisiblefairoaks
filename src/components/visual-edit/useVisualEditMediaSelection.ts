'use client';

import { useCallback } from 'react';
import { toast } from 'sonner';
import { type Block, nextBlockId } from '@/lib/blocks';
import type { MediaTarget } from '@/types/unified';
import type { ImageEditSession } from './visual-edit-types';

export interface VisualMediaSelection {
  url: string;
  alt?: string;
  name: string;
  width?: number | null;
  height?: number | null;
}

type ImageBlock = Extract<Block, { type: 'image' }>;
type ImageWriteOutcome = 'saved' | 'failed' | 'unsupported';

export interface VisualEditMediaSelectionOptions {
  mediaTarget: MediaTarget;
  imageSession: ImageEditSession | null;
  imageSessionRef: { current: ImageEditSession | null };
  setImageSession: (session: ImageEditSession | null) => void;
  vcBlockIndex: number | null;
  blocksRef: { current: Block[] };
  commitBlocks: (blocks: Block[], coalesceKey?: string | null) => void;
  setPageFeaturedImage: (url: string) => void;
  describeUnsaveableDocument: () => string | null;
  documentReadRefusal: () => string | null;
  persistImageEdit: (
    session: ImageEditSession,
    mutateImage: (block: ImageBlock) => Block,
    messages: {
      successMessage: string;
      copyRegionSuccessMessage?: string;
      errorMessage: string;
      copyRegionErrorMessage?: string;
    }
  ) => Promise<ImageWriteOutcome>;
  setMediaModalOpen: (open: boolean) => void;
}

/**
 * Apply one media-library selection to the page or the open image session.
 *
 * Every target writes into the page, so a document that is still loading or
 * unreadable refuses before anything changes. An image-replace restores its
 * preview only when there is no savable destination; a failed write keeps the
 * preview so Save can retry.
 */
export function useVisualEditMediaSelection({
  mediaTarget,
  imageSession,
  imageSessionRef,
  setImageSession,
  vcBlockIndex,
  blocksRef,
  commitBlocks,
  setPageFeaturedImage,
  describeUnsaveableDocument,
  documentReadRefusal,
  persistImageEdit,
  setMediaModalOpen,
}: VisualEditMediaSelectionOptions) {
  return useCallback(
    async (item: VisualMediaSelection) => {
      const mediaRefusal =
        mediaTarget === 'section' ? describeUnsaveableDocument() : documentReadRefusal();
      if (mediaRefusal) {
        toast.error(mediaRefusal);
        setMediaModalOpen(false);
        return;
      }
      if (mediaTarget === 'image-replace' && imageSession) {
        const { element: imgEl } = imageSession;
        const previousSrc = imgEl.src;
        const previousAlt = imgEl.alt;
        const nextAlt = item.alt || item.name;
        imgEl.src = item.url;
        if (nextAlt) imgEl.alt = nextAlt;
        const outcome = await persistImageEdit(
          imageSession,
          (target) => ({
            ...target,
            src: item.url,
            alt: nextAlt || target.alt,
            width: item.width ?? target.width,
            height: item.height ?? target.height,
          }),
          {
            successMessage: 'Image updated from S3 storage',
            copyRegionSuccessMessage: imageSession.copyRegionId
              ? `Region "${imageSession.copyRegionId}" image updated from S3`
              : undefined,
            errorMessage: 'Image selected from storage could not be saved',
            copyRegionErrorMessage: 'Failed to save copy region',
          }
        );
        if (outcome === 'unsupported') {
          imgEl.src = previousSrc;
          imgEl.alt = previousAlt;
          toast.error('This image is not inside a savable block.');
        } else if (outcome === 'saved') {
          imageSessionRef.current = null;
          setImageSession(null);
        }
        setMediaModalOpen(false);
        return;
      }
      if (mediaTarget === 'featured') {
        setPageFeaturedImage(item.url);
        toast.success('Featured image selected from Supabase storage');
      } else if (vcBlockIndex !== null && blocksRef.current[vcBlockIndex]?.type === 'image') {
        const currentBlock = blocksRef.current[vcBlockIndex] as ImageBlock;
        // Image replacement is a committed document change, not a preview:
        // it must participate in undo and re-pair the section frames.
        const nextBlocks = [...blocksRef.current];
        nextBlocks[vcBlockIndex] = {
          ...currentBlock,
          src: item.url,
          alt: item.alt || item.name,
          width: item.width ?? null,
          height: item.height ?? null,
        };
        commitBlocks(nextBlocks, `media-replace:${vcBlockIndex}`);
        toast.success('Image selected from Supabase storage');
      } else {
        const newImageBlock: Block = {
          id: nextBlockId(),
          type: 'image',
          src: item.url,
          alt: item.alt || item.name,
          caption: item.name,
          width: item.width ?? null,
          height: item.height ?? null,
        };
        const nextBlocks = [...blocksRef.current, newImageBlock];
        commitBlocks(nextBlocks);
        toast.success(`Inserted "${item.name}" as a new image section`);
      }
      setMediaModalOpen(false);
    },
    [
      blocksRef,
      commitBlocks,
      describeUnsaveableDocument,
      documentReadRefusal,
      imageSession,
      imageSessionRef,
      mediaTarget,
      persistImageEdit,
      setImageSession,
      setMediaModalOpen,
      setPageFeaturedImage,
      vcBlockIndex,
    ]
  );
}
