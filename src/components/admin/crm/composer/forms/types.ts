import type { ChangeEvent, RefObject } from 'react';
import type { ComposerBlock } from '../types';

export type UpdateComposerBlock = (id: string, updates: Partial<ComposerBlock>) => void;

export interface ComposerBlockFormProps<T extends ComposerBlock> {
  block: T;
  updateBlock: UpdateComposerBlock;
}

export interface ComposerBlockTokenProps {
  activeTokenBlockId: string | null;
  setActiveTokenBlockId: (id: string | null) => void;
  tokenPickerRef: RefObject<HTMLDivElement | null>;
  tokenTriggerRef: RefObject<HTMLButtonElement | null>;
  insertTokenIntoBlock: (blockId: string, token: string) => void;
}

export interface ComposerBlockMediaProps {
  openMediaLibraryForBlock: (blockId: string) => void;
  uploadingBlockId: string | null;
  handleQuickUploadForBlock: (blockId: string, e: ChangeEvent<HTMLInputElement>) => void;
}
