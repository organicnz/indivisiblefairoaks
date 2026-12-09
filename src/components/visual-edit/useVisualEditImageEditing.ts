'use client';

import { type MutableRefObject, useCallback } from 'react';
import { toast } from 'sonner';
import { uploadCRMMedia } from '@/lib/actions/crm';
import type { Block } from '@/lib/blocks';
import type { History as EditorHistory } from '@/lib/editor-history';
import { repairImageHistory, resolveImageBlockIndex } from '@/lib/visual-edit/image-history';
import type { WriteToBlockArgs, WriteToCopyRegionArgs } from './useBlockWriter';
import { resolveBlockContentRoot } from './visual-edit-overlay-helpers';
import type { ImageEditSession, ImageWriteOutcome } from './visual-edit-types';

type ImageBlock = Extract<Block, { type: 'image' }>;
type AltTextModal = {
  session: ImageEditSession;
  value: string;
  previousAlt: string;
} | null;

export interface VisualEditImageEditingScope {
  sessions: {
    imageSessionRef: MutableRefObject<ImageEditSession | null>;
    setImageSession: (session: ImageEditSession | null) => void;
    setIsUploadingImage: (uploading: boolean) => void;
    altTextModal: AltTextModal;
    setAltTextModal: (modal: AltTextModal) => void;
    isSavingAlt: boolean;
    setIsSavingAlt: (saving: boolean) => void;
  };
  model: {
    blocksRef: MutableRefObject<Block[]>;
    historyRef: MutableRefObject<EditorHistory>;
    setHistory: (history: EditorHistory) => void;
    commitBlocks: (next: Block[], coalesceKey?: string | null) => void;
    setBlocks: (next: Block[]) => void;
    refreshSections: (next: Block[]) => void;
    locate: (blockIndex: number) => HTMLElement | null;
  };
  write: {
    writeToBlock: (args: WriteToBlockArgs) => Promise<boolean>;
    writeToCopyRegion: (args: WriteToCopyRegionArgs) => Promise<boolean>;
    inlineEditOpen: () => boolean;
    documentReadRefusal: () => string | null;
  };
  focusFallback: () => void;
}

export interface VisualEditImageEditing {
  persistImageEdit: (
    session: ImageEditSession,
    mutateImage: (block: ImageBlock) => Block,
    messages: {
      successMessage: string;
      copyRegionSuccessMessage?: string;
      copyRegionErrorMessage?: string;
      errorMessage: string;
    }
  ) => Promise<ImageWriteOutcome>;
  restoreImageSession: (
    session: ImageEditSession,
    options?: { src?: boolean; alt?: boolean; altValue?: string }
  ) => void;
  handleSaveImageAlt: (session: ImageEditSession, newAlt: string) => Promise<boolean>;
  saveAltText: () => Promise<void>;
  cancelAltTextModal: () => void;
  handleDirectImageUpload: (e: React.ChangeEvent<HTMLInputElement>) => Promise<void>;
}

/**
 * The optimistic image write path and its rollback.
 *
 * Image saves are optimistic: the DOM and block model change before the server
 * answers. This hook owns the paired rollback, the failed-image history repair,
 * alt text and direct upload. The overlay keeps the session state; the hook
 * receives it through one session slice.
 */
export function useVisualEditImageEditing(
  scope: VisualEditImageEditingScope
): VisualEditImageEditing {
  const { sessions, model, write, focusFallback } = scope;
  const {
    imageSessionRef,
    setImageSession,
    setIsUploadingImage,
    altTextModal,
    setAltTextModal,
    isSavingAlt,
    setIsSavingAlt,
  } = sessions;
  const { blocksRef, historyRef, setHistory, commitBlocks, setBlocks, refreshSections, locate } =
    model;
  const { writeToBlock, writeToCopyRegion, inlineEditOpen, documentReadRefusal } = write;
  const focusEditorFallback = focusFallback;

  const persistImageEdit = useCallback(
    async (
      session: ImageEditSession,
      mutateImage: (block: ImageBlock) => Block,
      messages: {
        successMessage: string;
        copyRegionSuccessMessage?: string;
        errorMessage: string;
        copyRegionErrorMessage?: string;
      }
    ): Promise<ImageWriteOutcome> => {
      /*
       * An image write saves the block model. If text is still uncommitted in
       * the DOM, that model is missing the visible edit; refuse rather than
       * replace the page around it. The click layer normally closes the inline
       * session first, so this is the guard for the gap while it saves.
       */
      if (inlineEditOpen()) {
        toast.info('Save or cancel the inline text edit before changing this image.');
        return 'failed';
      }
      const { element, copyRegionId } = session;
      const blockIndex = resolveImageBlockIndex(blocksRef.current, session);
      if (copyRegionId) {
        const saved = await writeToCopyRegion({
          copyRegionId,
          successMessage: messages.copyRegionSuccessMessage ?? messages.successMessage,
          errorMessage: messages.copyRegionErrorMessage ?? messages.errorMessage,
        });
        if (saved) {
          session.baseSrc = element.src;
          session.baseAlt = element.alt;
        }
        return saved ? 'saved' : 'failed';
      }

      const target = blockIndex >= 0 ? blocksRef.current[blockIndex] : null;
      if (blockIndex < 0 || !target) return 'unsupported';

      const beginWrite = (): string => {
        session.writeCount += 1;
        return `${session.historyKey}:${session.writeCount}`;
      };

      const finishWrite = (writeKey: string, saved: boolean): ImageWriteOutcome => {
        if (!saved) {
          if (!session.failureKey) session.failureKey = writeKey;
          const failed = { src: element.src, alt: element.alt };
          if (
            !session.failedImages.some(
              (image) => image.src === failed.src && image.alt === failed.alt
            )
          ) {
            session.failedImages.push(failed);
          }
          return 'failed';
        }

        if (session.failureKey) {
          const nextHistory = repairImageHistory(
            historyRef.current,
            session,
            {
              historyKey: session.historyKey,
              failureKey: session.failureKey,
              failedImages: session.failedImages,
            },
            session.baseSrc,
            session.baseAlt,
            { successfulKey: writeKey }
          );
          if (nextHistory !== historyRef.current) {
            historyRef.current = nextHistory;
            setHistory(nextHistory);
          }
        }

        session.baseSrc = element.src;
        session.baseAlt = element.alt;
        session.failureKey = null;
        session.failedImages = [];
        return 'saved';
      };

      if (target.type === 'image') {
        const writeKey = beginWrite();
        const saved = await writeToBlock({
          blockIndex,
          blocks: blocksRef.current,
          coalesceKey: writeKey,
          successMessage: messages.successMessage,
          errorMessage: messages.errorMessage,
          mutate: (block) => (block.type === 'image' ? mutateImage(block) : undefined),
        });
        return finishWrite(writeKey, saved);
      }

      /**
       * Images also live inside rich-text blocks. Persisting only the image
       * block type made those edits a silent no-op: the attribute changed in the
       * live DOM, the save reported success, and the next load forgot it.
       * Serialize the block root that actually contains the image.
       */
      const blockRoot = locate(blockIndex);
      const contentRoot = blockRoot ? resolveBlockContentRoot(element, blockRoot) : null;
      if (
        contentRoot &&
        (target.type === 'paragraph' || target.type === 'quote' || target.type === 'callout')
      ) {
        const html = contentRoot.innerHTML;
        const writeKey = beginWrite();
        const saved = await writeToBlock({
          blockIndex,
          blocks: blocksRef.current,
          coalesceKey: writeKey,
          successMessage: messages.successMessage,
          errorMessage: messages.errorMessage,
          mutate: (block) =>
            block.type === 'paragraph' || block.type === 'quote' || block.type === 'callout'
              ? { ...block, html }
              : undefined,
        });
        return finishWrite(writeKey, saved);
      }

      return 'unsupported';
    },
    [locate, writeToBlock, writeToCopyRegion, setHistory]
  );

  /**
   * Restore an image session's preview and the block model that contains it.
   *
   * Image saves are optimistic: `writeToBlock` commits before the backend
   * responds. When a write fails, or the operator cancels after a failure, the
   * DOM and the model must be rolled back together. Restoring only the DOM
   * leaves the next save writing the failed value; restoring the whole block
   * would discard unrelated edits. Restore the image fields in place.
   */

  const restoreImageSession = useCallback(
    (
      session: ImageEditSession,
      options: { src?: boolean; alt?: boolean; altValue?: string } = {}
    ) => {
      const nextSrc = options.src === false ? session.element.src : session.initialSrc;
      const nextAlt =
        options.altValue ?? (options.alt === false ? session.element.alt : session.initialAlt);
      session.element.src = nextSrc;
      session.element.alt = nextAlt;

      const { copyRegionId } = session;
      const blockIndex = resolveImageBlockIndex(blocksRef.current, session);
      if (copyRegionId || blockIndex < 0) return;
      const target = blocksRef.current[blockIndex];
      if (!target) return;
      const blockRoot = locate(blockIndex);
      if (!blockRoot || !blockRoot.contains(session.element)) return;

      const nextBlocks = [...blocksRef.current];

      /**
       * Apply the restored block without creating a history step for
       * provisional work. Cancelling removes the failed run and rewrites later
       * snapshots; earlier successful image writes stay in history.
       */
      const commitRestored = () => {
        if (session.failureKey) {
          const nextHistory = repairImageHistory(
            historyRef.current,
            session,
            {
              historyKey: session.historyKey,
              failureKey: session.failureKey,
              failedImages: session.failedImages,
            },
            nextSrc,
            nextAlt
          );
          if (nextHistory !== historyRef.current) {
            historyRef.current = nextHistory;
            setHistory(nextHistory);
          }
          blocksRef.current = nextBlocks;
          setBlocks(nextBlocks);
          refreshSections(nextBlocks);
          return;
        }
        commitBlocks(nextBlocks, null);
      };

      if (target.type === 'image') {
        nextBlocks[blockIndex] = { ...target, src: nextSrc, alt: nextAlt };
        commitRestored();
        return;
      }

      const contentRoot = resolveBlockContentRoot(session.element, blockRoot);
      if (
        contentRoot &&
        (target.type === 'paragraph' || target.type === 'quote' || target.type === 'callout')
      ) {
        nextBlocks[blockIndex] = { ...target, html: contentRoot.innerHTML };
        commitRestored();
      }
    },
    [commitBlocks, locate, refreshSections]
  );

  const handleSaveImageAlt = useCallback(
    async (session: ImageEditSession, newAlt: string): Promise<boolean> => {
      const refusal = documentReadRefusal();
      if (refusal) {
        toast.error(refusal);
        return false;
      }
      const previousAlt = session.element.alt;
      session.element.alt = newAlt;
      const outcome = await persistImageEdit(session, (block) => ({ ...block, alt: newAlt }), {
        successMessage: 'Image alt text updated',
        copyRegionSuccessMessage: 'Alt text saved to copy region',
        errorMessage: 'Failed to save alt text',
      });
      if (outcome === 'unsupported') {
        session.element.alt = previousAlt;
        toast.error('Alt text cannot be saved for this block type');
        return false;
      }
      if (outcome === 'saved') {
        session.initialAlt = newAlt;
        session.initialSrc = session.element.src;
        return true;
      }
      return false;
    },
    [persistImageEdit, documentReadRefusal]
  );

  const saveAltText = useCallback(async () => {
    const modal = altTextModal;
    if (!modal || isSavingAlt) return;
    setIsSavingAlt(true);
    try {
      const saved = await handleSaveImageAlt(modal.session, modal.value);
      if (saved) setAltTextModal(null);
    } catch {
      toast.error('Failed to save alt text');
    } finally {
      setIsSavingAlt(false);
    }
  }, [altTextModal, handleSaveImageAlt, isSavingAlt]);

  const cancelAltTextModal = useCallback(() => {
    const modal = altTextModal;
    if (!modal || isSavingAlt) return;
    const imageDetached = !modal.session.element.isConnected;
    restoreImageSession(modal.session, { src: false, altValue: modal.previousAlt });
    if (imageDetached) focusEditorFallback();
    setAltTextModal(null);
  }, [altTextModal, isSavingAlt, restoreImageSession]);

  const handleDirectImageUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file || !imageSessionRef.current) return;
      const refusal = documentReadRefusal();
      if (refusal) {
        toast.error(refusal);
        if (e.target) e.target.value = '';
        return;
      }
      setIsUploadingImage(true);
      try {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('folder', 'content');
        const res = await uploadCRMMedia(formData);
        if (res.success && res.data?.url) {
          if (res.warning) toast.warning(res.warning);
          const newUrl = res.data.url;
          const session = imageSessionRef.current;
          const previousSrc = session.element.src;
          session.element.src = newUrl;
          const outcome = await persistImageEdit(session, (block) => ({ ...block, src: newUrl }), {
            successMessage: 'Image replaced and saved',
            copyRegionSuccessMessage: 'Image uploaded and saved to region!',
            copyRegionErrorMessage: 'Image uploaded but region save failed',
            errorMessage: 'Image uploaded but page save failed',
          });
          /*
           * The upload succeeded, but the image has nowhere to be written or
           * the write failed. Restore the old preview only when the target is
           * unsupported; a transient backend failure keeps the new preview so
           * Save can retry the same image. Either way the panel stays open.
           */
          if (outcome === 'unsupported') {
            session.element.src = previousSrc;
            toast.error('This image is not inside a savable block.');
            return;
          }
          if (outcome === 'failed') return;
          setImageSession(null);
          imageSessionRef.current = null;
        } else {
          toast.error(res.error || 'Failed to upload image file');
        }
      } catch {
        toast.error('Image upload failed');
      } finally {
        setIsUploadingImage(false);
        if (e.target) e.target.value = '';
      }
    },
    [persistImageEdit, documentReadRefusal]
  );
  return {
    persistImageEdit,
    restoreImageSession,
    handleSaveImageAlt,
    saveAltText,
    cancelAltTextModal,
    handleDirectImageUpload,
  };
}
