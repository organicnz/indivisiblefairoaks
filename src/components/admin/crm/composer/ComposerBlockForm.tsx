'use client';

import type { ChangeEvent, RefObject } from 'react';
import { ButtonComposerBlockForm } from './forms/ButtonComposerBlockForm';
import { CalloutComposerBlockForm } from './forms/CalloutComposerBlockForm';
import { EventComposerBlockForm } from './forms/EventComposerBlockForm';
import { HeaderComposerBlockForm } from './forms/HeaderComposerBlockForm';
import { ImageComposerBlockForm } from './forms/ImageComposerBlockForm';
import { ListComposerBlockForm } from './forms/ListComposerBlockForm';
import { QuoteComposerBlockForm } from './forms/QuoteComposerBlockForm';
import { SignoffComposerBlockForm } from './forms/SignoffComposerBlockForm';
import { SocialComposerBlockForm } from './forms/SocialComposerBlockForm';
import { StatComposerBlockForm } from './forms/StatComposerBlockForm';
import { TextComposerBlockForm } from './forms/TextComposerBlockForm';
import type { ComposerBlock } from './types';

interface ComposerBlockFormProps {
  block: ComposerBlock;
  updateBlock: (id: string, updates: Partial<ComposerBlock>) => void;
  activeTokenBlockId: string | null;
  setActiveTokenBlockId: (id: string | null) => void;
  tokenPickerRef: RefObject<HTMLDivElement | null>;
  tokenTriggerRef: RefObject<HTMLButtonElement | null>;
  insertTokenIntoBlock: (blockId: string, token: string) => void;
  openMediaLibraryForBlock: (blockId: string) => void;
  uploadingBlockId: string | null;
  handleQuickUploadForBlock: (blockId: string, e: ChangeEvent<HTMLInputElement>) => void;
}

/**
 * Dispatcher for the edit form of one composer block. Each block type owns its
 * fields in `./forms/<Type>ComposerBlockForm`, and this component only narrows
 * and delegates so the branch table cannot grow into another monolithic form.
 */
export function ComposerBlockForm({
  block,
  updateBlock,
  activeTokenBlockId,
  setActiveTokenBlockId,
  tokenPickerRef,
  tokenTriggerRef,
  insertTokenIntoBlock,
  openMediaLibraryForBlock,
  uploadingBlockId,
  handleQuickUploadForBlock,
}: ComposerBlockFormProps) {
  return (
    <div className="space-y-3">
      {block.type === 'header' && (
        <HeaderComposerBlockForm block={block} updateBlock={updateBlock} />
      )}
      {block.type === 'text' && (
        <TextComposerBlockForm
          block={block}
          updateBlock={updateBlock}
          activeTokenBlockId={activeTokenBlockId}
          setActiveTokenBlockId={setActiveTokenBlockId}
          tokenPickerRef={tokenPickerRef}
          tokenTriggerRef={tokenTriggerRef}
          insertTokenIntoBlock={insertTokenIntoBlock}
        />
      )}
      {block.type === 'image' && (
        <ImageComposerBlockForm
          block={block}
          updateBlock={updateBlock}
          openMediaLibraryForBlock={openMediaLibraryForBlock}
          uploadingBlockId={uploadingBlockId}
          handleQuickUploadForBlock={handleQuickUploadForBlock}
        />
      )}
      {block.type === 'quote' && <QuoteComposerBlockForm block={block} updateBlock={updateBlock} />}
      {block.type === 'stat' && <StatComposerBlockForm block={block} updateBlock={updateBlock} />}
      {block.type === 'list' && <ListComposerBlockForm block={block} updateBlock={updateBlock} />}
      {block.type === 'social' && (
        <SocialComposerBlockForm block={block} updateBlock={updateBlock} />
      )}
      {block.type === 'callout' && (
        <CalloutComposerBlockForm block={block} updateBlock={updateBlock} />
      )}
      {block.type === 'button' && (
        <ButtonComposerBlockForm block={block} updateBlock={updateBlock} />
      )}
      {block.type === 'event' && <EventComposerBlockForm block={block} updateBlock={updateBlock} />}
      {block.type === 'divider' && (
        <div className="py-2 text-center text-muted-foreground">
          <div className="h-px w-full bg-surface-muted" />
        </div>
      )}
      {block.type === 'signoff' && (
        <SignoffComposerBlockForm block={block} updateBlock={updateBlock} />
      )}
    </div>
  );
}
