'use client';

import { type Dispatch, type SetStateAction, useRef, useState } from 'react';
import type { Block } from '@/lib/blocks';
import { type History as EditorHistory, EMPTY_HISTORY } from '@/lib/editor-history';
import type { VisualContentRow } from '@/types/unified';
import type { DocumentLoadState } from './useVisualEditDocumentLoad';

export interface VisualEditDocumentStateApi {
  blocks: Block[];
  setBlocks: Dispatch<SetStateAction<Block[]>>;
  blocksRef: { current: Block[] };
  contentRow: VisualContentRow | null;
  setContentRow: Dispatch<SetStateAction<VisualContentRow | null>>;
  pageTitle: string;
  setPageTitle: Dispatch<SetStateAction<string>>;
  pageSlug: string;
  setPageSlug: Dispatch<SetStateAction<string>>;
  pageFeaturedImage: string;
  setPageFeaturedImage: Dispatch<SetStateAction<string>>;
  pageStatus: 'publish' | 'draft';
  setPageStatus: Dispatch<SetStateAction<'publish' | 'draft'>>;
  savedBody: string;
  setSavedBody: Dispatch<SetStateAction<string>>;
  documentLoadState: DocumentLoadState;
  setDocumentLoadState: Dispatch<SetStateAction<DocumentLoadState>>;
  documentLoadStateRef: { current: DocumentLoadState };
  history: EditorHistory;
  setHistory: Dispatch<SetStateAction<EditorHistory>>;
  historyRef: { current: EditorHistory };
  recoveredDraft: Block[] | null;
  setRecoveredDraft: Dispatch<SetStateAction<Block[] | null>>;
}

/**
 * The document the overlay is editing.
 *
 * These values describe one saved row and the local model loaded from it. They
 * change together on load, save and document replacement, so they live in one
 * owner rather than as a set of independent `useState` declarations that every
 * write path has to remember to update.
 */
export function useVisualEditDocumentState(): VisualEditDocumentStateApi {
  const [blocks, setBlocks] = useState<Block[]>([]);
  const blocksRef = useRef<Block[]>([]);
  blocksRef.current = blocks;

  const [contentRow, setContentRow] = useState<VisualContentRow | null>(null);
  const [pageTitle, setPageTitle] = useState('');
  const [pageSlug, setPageSlug] = useState('');
  const [pageFeaturedImage, setPageFeaturedImage] = useState('');
  const [pageStatus, setPageStatus] = useState<'publish' | 'draft'>('draft');
  const [savedBody, setSavedBody] = useState('');
  const [documentLoadState, setDocumentLoadState] = useState<DocumentLoadState>('loading');
  const documentLoadStateRef = useRef<DocumentLoadState>(documentLoadState);
  documentLoadStateRef.current = documentLoadState;

  const [history, setHistory] = useState<EditorHistory>(EMPTY_HISTORY);
  const historyRef = useRef<EditorHistory>(EMPTY_HISTORY);
  historyRef.current = history;

  const [recoveredDraft, setRecoveredDraft] = useState<Block[] | null>(null);

  return {
    blocks,
    setBlocks,
    blocksRef,
    contentRow,
    setContentRow,
    pageTitle,
    setPageTitle,
    pageSlug,
    setPageSlug,
    pageFeaturedImage,
    setPageFeaturedImage,
    pageStatus,
    setPageStatus,
    savedBody,
    setSavedBody,
    documentLoadState,
    setDocumentLoadState,
    documentLoadStateRef,
    history,
    setHistory,
    historyRef,
    recoveredDraft,
    setRecoveredDraft,
  };
}
