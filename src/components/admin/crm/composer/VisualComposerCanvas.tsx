'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import { uploadCRMMedia } from '@/lib/actions/crm';
import { contentImageFileError } from '@/lib/content-image';
import { editorialReadingStatsFromText } from '@/lib/editorial-metrics';
import { ComposerBlockPalette } from './ComposerBlockPalette';
import { ComposerCanvasBlock } from './ComposerCanvasBlock';
import { ComposerCanvasToolbar } from './ComposerCanvasToolbar';
import { CRMMediaLibraryModal } from './CRMMediaLibraryModal';
import {
  composerBlockText,
  createComposerBlock,
  duplicateComposerBlock,
  genComposerBlockId,
  insertTokenIntoComposerBlock,
  mediaAltFromFilename,
  morphComposerBlock,
  moveComposerBlock,
} from './canvas-model';
import type { ComposerBlock } from './types';
import { useComposerCanvasHistory } from './useComposerCanvasHistory';

interface Props {
  blocks: ComposerBlock[];
  onChange: (blocks: ComposerBlock[]) => void;
}

/**
 * The CRM visual email composer's block canvas.
 *
 * `useComposerCanvasHistory` owns the undo/redo stack and keyboard shortcuts,
 * `canvas-model.ts` owns block creation, duplication, conversion and token
 * insertion, and `ComposerCanvasBlock` renders one block row. This component
 * keeps the selection/preview/media state and the callbacks that connect them.
 */
export function VisualComposerCanvas({ blocks, onChange }: Props) {
  const { canUndo, canRedo, commitChange, handleUndo, handleRedo } = useComposerCanvasHistory(
    blocks,
    onChange
  );

  // Per-block display mode: which blocks are rendered in live visual preview vs form view
  const [previewBlockIds, setPreviewBlockIds] = useState<Set<string>>(new Set());
  // Collapsed block state for birds-eye view
  const [collapsedBlockIds, setCollapsedBlockIds] = useState<Set<string>>(new Set());
  // Token picker dropdown state per block
  const [activeTokenBlockId, setActiveTokenBlockId] = useState<string | null>(null);
  const tokenPickerRef = useRef<HTMLDivElement | null>(null);
  const tokenTriggerRef = useRef<HTMLButtonElement | null>(null);

  // Close token picker on Escape or outside click
  useEffect(() => {
    if (!activeTokenBlockId) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setActiveTokenBlockId(null);
        tokenTriggerRef.current?.focus();
      }
    };

    const handleClickOutside = (e: MouseEvent) => {
      if (tokenPickerRef.current && !tokenPickerRef.current.contains(e.target as Node)) {
        setActiveTokenBlockId(null);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [activeTokenBlockId]);

  // Canvas viewport simulation: Full width, Standard email 600px, Mobile 375px
  const [canvasViewport, setCanvasViewport] = useState<'full' | 'standard' | 'mobile'>('full');

  // Realtime word count and reading time across composer blocks
  const readingStats = useMemo(() => {
    const { words, minutes } = editorialReadingStatsFromText(
      blocks.map(composerBlockText).join(' ')
    );
    return { words, readingMinutes: minutes };
  }, [blocks]);

  // Supabase Media Library Modal state
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [mediaTargetBlockId, setMediaTargetBlockId] = useState<string | null>(null);
  const [uploadingBlockId, setUploadingBlockId] = useState<string | null>(null);

  const updateBlock = (id: string, updates: Partial<ComposerBlock>) => {
    commitChange(blocks.map((b) => (b.id === id ? ({ ...b, ...updates } as ComposerBlock) : b)));
  };

  const removeBlock = (id: string) => {
    const targetBlock = blocks.find((b) => b.id === id);
    const label = targetBlock ? `${targetBlock.type} block` : 'Block';
    if (blocks.length <= 1) {
      commitChange([{ id: genComposerBlockId(), type: 'text', content: '' }]);
      toast(`${label} reset to empty text block`, {
        action: { label: 'Undo', onClick: handleUndo },
      });
      return;
    }
    commitChange(blocks.filter((b) => b.id !== id));
    toast(`${label} removed`, {
      action: { label: 'Undo', onClick: handleUndo },
    });
  };

  const moveBlock = (index: number, direction: 'up' | 'down') => {
    const next = moveComposerBlock(blocks, index, direction);
    if (next) commitChange(next);
  };

  const duplicateBlock = (index: number) => {
    const target = blocks[index];
    if (!target) return;
    const clone = duplicateComposerBlock(target);
    const next = [...blocks];
    next.splice(index + 1, 0, clone);
    commitChange(next);
  };

  const addBlock = (type: ComposerBlock['type'], initialData?: Partial<ComposerBlock>) => {
    commitChange([...blocks, createComposerBlock(type, initialData)]);
  };

  // Convert/morph block type
  const morphBlockType = (block: ComposerBlock, newType: ComposerBlock['type']) => {
    const converted = morphComposerBlock(block, newType);
    if (!converted) return;
    commitChange(blocks.map((b) => (b.id === block.id ? converted : b)));
  };

  const toggleBlockPreview = (id: string) => {
    setPreviewBlockIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllPreviews = () => {
    if (previewBlockIds.size === blocks.length) {
      setPreviewBlockIds(new Set());
    } else {
      setPreviewBlockIds(new Set(blocks.map((b) => b.id)));
    }
  };

  const toggleBlockCollapse = (id: string) => {
    setCollapsedBlockIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllCollapse = () => {
    if (collapsedBlockIds.size === blocks.length) {
      setCollapsedBlockIds(new Set());
    } else {
      setCollapsedBlockIds(new Set(blocks.map((b) => b.id)));
    }
  };

  const insertTokenIntoBlock = (blockId: string, token: string) => {
    commitChange(
      blocks.map((b) => (b.id === blockId ? insertTokenIntoComposerBlock(b, token) : b))
    );
    setActiveTokenBlockId(null);
  };

  const openMediaLibraryForBlock = (blockId: string) => {
    setMediaTargetBlockId(blockId);
    setMediaModalOpen(true);
  };

  const openMediaLibraryGlobal = () => {
    setMediaTargetBlockId(null);
    setMediaModalOpen(true);
  };

  const handleSelectMedia = (media: { url: string; alt?: string; name: string }) => {
    if (mediaTargetBlockId) {
      updateBlock(mediaTargetBlockId, {
        url: media.url,
        alt: media.alt || mediaAltFromFilename(media.name),
      });
      toast.success('Media applied to block');
    } else {
      addBlock('image', {
        url: media.url,
        alt: media.alt || mediaAltFromFilename(media.name),
        alignment: 'center',
      });
      toast.success('Image block created from Supabase Storage');
    }
    setMediaModalOpen(false);
    setMediaTargetBlockId(null);
  };

  const handleQuickUploadForBlock = async (
    blockId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    const file = files[0];
    const invalid = contentImageFileError(file, 'crm');
    if (invalid) {
      toast.error(invalid);
      return;
    }
    const formData = new FormData();
    formData.append('file', file);
    setUploadingBlockId(blockId);
    try {
      const res = await uploadCRMMedia(formData);
      if (res.success && res.data) {
        toast.success(`Uploaded ${res.data.name} to Supabase S3 storage`);
        if (res.warning) toast.warning(res.warning);
        updateBlock(blockId, {
          url: res.data.url,
          alt: mediaAltFromFilename(res.data.name),
        });
      } else {
        toast.error(res.error || 'Upload failed');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploadingBlockId(null);
      e.target.value = '';
    }
  };

  return (
    <div className="compose-canvas space-y-4">
      <ComposerCanvasToolbar
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        blockCount={blocks.length}
        readingStats={readingStats}
        canvasViewport={canvasViewport}
        onCanvasViewportChange={setCanvasViewport}
        onBrowseMedia={openMediaLibraryGlobal}
        allPreviewing={previewBlockIds.size === blocks.length}
        onToggleAllPreviews={toggleAllPreviews}
        allCollapsed={collapsedBlockIds.size === blocks.length}
        onToggleAllCollapse={toggleAllCollapse}
      />

      {/* Visual Canvas Block List with responsive email simulation frame */}
      <div
        className={`transition-all duration-300 mx-auto ${
          canvasViewport === 'mobile'
            ? 'max-w-[375px] rounded-3xl border-2 border-border/80 shadow-hero p-3 bg-surface-card'
            : canvasViewport === 'standard'
              ? 'max-w-[600px] rounded-2xl border border-border shadow-card p-4 bg-surface-card'
              : 'w-full'
        }`}
      >
        <div className="space-y-3">
          {blocks.map((block, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === blocks.length - 1;
            return (
              <ComposerCanvasBlock
                key={block.id}
                block={block}
                index={idx}
                isFirst={isFirst}
                isLast={isLast}
                isPreviewing={previewBlockIds.has(block.id)}
                isCollapsed={collapsedBlockIds.has(block.id)}
                onTogglePreview={() => toggleBlockPreview(block.id)}
                onMoveUp={() => moveBlock(idx, 'up')}
                onMoveDown={() => moveBlock(idx, 'down')}
                onDuplicate={() => duplicateBlock(idx)}
                onToggleCollapse={() => toggleBlockCollapse(block.id)}
                onRemove={() => removeBlock(block.id)}
                onMorph={(newType) => morphBlockType(block, newType)}
                updateBlock={updateBlock}
                activeTokenBlockId={activeTokenBlockId}
                setActiveTokenBlockId={setActiveTokenBlockId}
                tokenPickerRef={tokenPickerRef}
                tokenTriggerRef={tokenTriggerRef}
                insertTokenIntoBlock={insertTokenIntoBlock}
                openMediaLibraryForBlock={openMediaLibraryForBlock}
                uploadingBlockId={uploadingBlockId}
                handleQuickUploadForBlock={handleQuickUploadForBlock}
              />
            );
          })}
        </div>
      </div>

      <ComposerBlockPalette onAddBlock={addBlock} />

      {/* Supabase S3 Media Library Modal */}
      <CRMMediaLibraryModal
        isOpen={mediaModalOpen}
        onClose={() => {
          setMediaModalOpen(false);
          setMediaTargetBlockId(null);
        }}
        onSelectMedia={handleSelectMedia}
        initialFolder="crm"
      />
    </div>
  );
}
