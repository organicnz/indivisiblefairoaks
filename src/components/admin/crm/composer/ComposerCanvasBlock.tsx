'use client';

import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Calendar,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Heading,
  Image as ImageIcon,
  List as ListIcon,
  Minus,
  PenTool,
  Quote as QuoteIcon,
  Share2,
  Trash2,
  Type,
} from 'lucide-react';
import type { ChangeEvent, RefObject } from 'react';
import { ComposerBlockForm } from './ComposerBlockForm';
import { ComposerBlockPreview } from './ComposerBlockPreview';
import type { ComposerBlock } from './types';

export interface ComposerCanvasBlockProps {
  block: ComposerBlock;
  index: number;
  isFirst: boolean;
  isLast: boolean;
  isPreviewing: boolean;
  isCollapsed: boolean;
  onTogglePreview: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDuplicate: () => void;
  onToggleCollapse: () => void;
  onRemove: () => void;
  onMorph: (newType: ComposerBlock['type']) => void;
  updateBlock: (id: string, updates: Partial<ComposerBlock>) => void;
  activeTokenBlockId: string | null;
  setActiveTokenBlockId: (id: string | null) => void;
  tokenPickerRef: RefObject<HTMLDivElement | null>;
  tokenTriggerRef: RefObject<HTMLButtonElement | null>;
  insertTokenIntoBlock: (blockId: string, token: string) => void;
  openMediaLibraryForBlock: (blockId: string) => void;
  uploadingBlockId: string | null;
  handleQuickUploadForBlock: (blockId: string, event: ChangeEvent<HTMLInputElement>) => void;
}

/**
 * One block row in the visual composer: its type badge, conversion menu,
 * preview/reorder/duplicate/collapse/delete controls and either the live
 * preview or the edit form.
 */
export function ComposerCanvasBlock({
  block,
  index,
  isFirst,
  isLast,
  isPreviewing,
  isCollapsed,
  onTogglePreview,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onToggleCollapse,
  onRemove,
  onMorph,
  updateBlock,
  activeTokenBlockId,
  setActiveTokenBlockId,
  tokenPickerRef,
  tokenTriggerRef,
  insertTokenIntoBlock,
  openMediaLibraryForBlock,
  uploadingBlockId,
  handleQuickUploadForBlock,
}: ComposerCanvasBlockProps) {
  return (
    <div className="group relative rounded-2xl border border-border bg-surface-card p-4 shadow-2xs transition-all hover:border-border hover:shadow-xs">
      {/* Block Header & Action Controls */}
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-border">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-surface-muted text-muted-foreground">
            {block.type === 'header' && (
              <Heading size={12} className="text-primary dark:text-primary-on-dark" />
            )}
            {block.type === 'text' && <Type size={12} className="text-muted-foreground" />}
            {block.type === 'image' && <ImageIcon size={12} className="text-cyan-600" />}
            {block.type === 'quote' && <QuoteIcon size={12} className="text-amber-600" />}
            {block.type === 'stat' && <BarChart3 size={12} className="text-emerald-600" />}
            {block.type === 'list' && <ListIcon size={12} className="text-indigo-600" />}
            {block.type === 'social' && <Share2 size={12} className="text-blue-600" />}
            {block.type === 'callout' && <AlertCircle size={12} className="text-amber-500" />}
            {block.type === 'button' && <ExternalLink size={12} className="text-blue-500" />}
            {block.type === 'event' && <Calendar size={12} className="text-purple-500" />}
            {block.type === 'divider' && <Minus size={12} className="text-muted-foreground" />}
            {block.type === 'signoff' && <PenTool size={12} className="text-emerald-500" />}
            {block.type}
          </span>
          <span className="text-[10px] font-bold text-muted-foreground">#{index + 1}</span>

          {/* Morph Block dropdown for compatible text-like blocks */}
          {['text', 'header', 'callout', 'quote'].includes(block.type) && (
            <select
              value={block.type}
              onChange={(e) => onMorph(e.target.value as ComposerBlock['type'])}
              title="Convert block type"
              aria-label={`Convert block ${index + 1} type`}
              className="text-[10px] font-bold text-muted-foreground bg-transparent border-none py-0 pl-1 pr-4 focus:ring-0 cursor-pointer hover:text-foreground"
            >
              <option value="text">as Text</option>
              <option value="header">as Header</option>
              <option value="callout">as Callout</option>
              <option value="quote">as Quote</option>
            </select>
          )}
        </div>

        {/* Toolbar: Preview toggle, Reorder, Duplicate, Collapse, Delete */}
        <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={onTogglePreview}
            title={isPreviewing ? 'Show edit form' : 'Live visual preview'}
            aria-label={`Toggle preview for block ${index + 1}`}
            className={`p-1 rounded transition-colors ${
              isPreviewing
                ? 'text-primary dark:text-primary-on-dark bg-primary/10 hover:bg-primary/20'
                : 'text-muted-foreground hover:text-foreground hover:bg-surface-muted'
            }`}
          >
            {isPreviewing ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
          <button
            type="button"
            onClick={onMoveUp}
            disabled={isFirst}
            title="Move up"
            aria-label={`Move block ${index + 1} up`}
            className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-surface-muted disabled:opacity-20"
          >
            <ArrowUp size={14} />
          </button>
          <button
            type="button"
            onClick={onMoveDown}
            disabled={isLast}
            title="Move down"
            aria-label={`Move block ${index + 1} down`}
            className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-surface-muted disabled:opacity-20"
          >
            <ArrowDown size={14} />
          </button>
          <button
            type="button"
            onClick={onDuplicate}
            title="Duplicate block"
            aria-label={`Duplicate block ${index + 1}`}
            className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-surface-muted"
          >
            <Copy size={14} />
          </button>
          <button
            type="button"
            onClick={onToggleCollapse}
            title={isCollapsed ? 'Expand block' : 'Collapse block'}
            aria-label={`Collapse block ${index + 1}`}
            className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-surface-muted"
          >
            {isCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
          </button>
          <button
            type="button"
            onClick={onRemove}
            title="Delete block"
            aria-label={`Delete block ${index + 1}`}
            className="p-1 rounded text-muted-foreground hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Block Content Rendering: Live Visual Preview vs Form */}
      {!isCollapsed &&
        (isPreviewing ? (
          <ComposerBlockPreview block={block} />
        ) : (
          /* Form Input Mode for Block Editing */
          <ComposerBlockForm
            block={block}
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
        ))}
    </div>
  );
}
