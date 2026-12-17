'use client';

import { FolderOpen, Image as ImageIcon, Loader2, UploadCloud } from 'lucide-react';
import { CONTENT_IMAGE_ACCEPT } from '@/lib/content-image';
import type { ComposerBlock, ImageBlock } from '../types';
import type { ComposerBlockFormProps, ComposerBlockMediaProps } from './types';

export function ImageComposerBlockForm({
  block,
  updateBlock,
  openMediaLibraryForBlock,
  uploadingBlockId,
  handleQuickUploadForBlock,
}: ComposerBlockFormProps<Extract<ComposerBlock, { type: 'image' }>> & ComposerBlockMediaProps) {
  const uploading = uploadingBlockId === block.id;
  return (
    <div className="space-y-3">
      {/* Supabase Storage Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-muted border border-border">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold text-foreground flex items-center gap-1.5">
            <ImageIcon size={14} className="text-primary dark:text-primary-on-dark" />
            <span>Supabase S3 Media</span>
          </span>
          {block.url?.includes('/storage/v1/object/public/media/') && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
              ✓ Hosted in Storage
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => openMediaLibraryForBlock(block.id)}
            className="px-2.5 py-1 rounded-lg bg-surface-card border border-border hover:bg-surface-muted text-foreground text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs"
          >
            <FolderOpen size={13} className="text-primary dark:text-primary-on-dark" />
            <span>Browse Storage</span>
          </button>
          <label className="cursor-pointer px-2.5 py-1 rounded-lg bg-primary hover:bg-primary-dark text-white text-xs font-bold transition-all flex items-center gap-1.5 shadow-2xs">
            {uploading ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Uploading...</span>
              </>
            ) : (
              <>
                <UploadCloud size={13} />
                <span>Upload New</span>
              </>
            )}
            <input
              type="file"
              accept={CONTENT_IMAGE_ACCEPT}
              aria-label="Upload new media file"
              onChange={(e) => handleQuickUploadForBlock(block.id, e)}
              disabled={uploading}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Image preview thumbnail inside form if url is set */}
      {block.url && (
        <div className="relative aspect-video max-h-48 rounded-xl border border-border overflow-hidden bg-surface-muted flex items-center justify-center">
          {/* biome-ignore lint/performance/noImgElement: user-supplied external campaign banner in visual composer preview */}
          <img
            src={block.url}
            alt={block.alt || 'Preview'}
            className="w-full h-full object-cover"
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="sm:col-span-2 block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Image URL *</span>
          <input
            type="url"
            value={block.url}
            onChange={(e) => updateBlock(block.id, { url: e.target.value })}
            placeholder="https://... or select from Supabase Storage"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </label>
        <label className="block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Alignment</span>
          <select
            value={block.alignment || 'center'}
            onChange={(e) =>
              updateBlock(block.id, {
                alignment: e.target.value as ImageBlock['alignment'],
              })
            }
            className="w-full px-2.5 py-1.5 rounded-lg border border-border text-xs font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          >
            <option value="center">Center</option>
            <option value="left">Left</option>
            <option value="right">Right</option>
            <option value="full">Full Width</option>
          </select>
        </label>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label className="block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Alt Text (Accessibility)</span>
          <input
            type="text"
            value={block.alt}
            onChange={(e) => updateBlock(block.id, { alt: e.target.value })}
            placeholder="e.g. Fair Oaks democracy rally attendees"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </label>
        <label className="block text-[10px] font-black uppercase text-muted-foreground">
          <span className="block mb-1">Click-through Link URL (Optional)</span>
          <input
            type="url"
            value={block.linkUrl || ''}
            onChange={(e) => updateBlock(block.id, { linkUrl: e.target.value })}
            placeholder="https://indivisiblefairoaks.org/actions"
            className="w-full px-3 py-1.5 rounded-lg border border-border text-xs font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
          />
        </label>
      </div>
      <label className="block text-[10px] font-black uppercase text-muted-foreground">
        <span className="block mb-1">Caption Note (Optional)</span>
        <input
          type="text"
          value={block.caption || ''}
          onChange={(e) => updateBlock(block.id, { caption: e.target.value })}
          placeholder="Photo credit or brief note..."
          className="w-full px-3 py-1.5 rounded-lg border border-border text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary font-normal"
        />
      </label>
    </div>
  );
}
