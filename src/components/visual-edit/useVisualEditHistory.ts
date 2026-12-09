'use client';

import { toast } from 'sonner';
import { type Block, cloneBlockWithFreshIds, parseHtml, serializeBlocks } from '@/lib/blocks';
import {
  type History,
  record as recordHistory,
  redo as redoHistory,
  undo as undoHistory,
} from '@/lib/editor-history';

export interface VisualEditHistoryScope {
  blocksRef: { current: Block[] };
  setBlocks: (blocks: Block[]) => void;
  history: History;
  setHistory: (history: History) => void;
  historyRef: { current: History };
  body: string;
  refreshSections: (blocks: Block[]) => void;
  inlineEditOpen: () => boolean;
  imageEditOpen: () => boolean;
  documentReadRefusal: () => string | null;
}

/** The one block mutation path and its undo/redo history. */
export function useVisualEditHistory(scope: VisualEditHistoryScope) {
  const commitBlocks = (next: Block[], coalesceKey: string | null = null) => {
    const previous = serializeBlocks(scope.blocksRef.current);
    const current = serializeBlocks(next);
    if (previous === current) return;
    scope.blocksRef.current = next;
    scope.setBlocks(next);
    const nextHistory = recordHistory(scope.historyRef.current, previous, current, coalesceKey);
    scope.historyRef.current = nextHistory;
    scope.setHistory(nextHistory);
    scope.refreshSections(next);
  };

  const restore = (restored: Block[], nextHistory: History) => {
    scope.blocksRef.current = restored;
    scope.setBlocks(restored);
    scope.historyRef.current = nextHistory;
    scope.setHistory(nextHistory);
    scope.refreshSections(restored);
  };

  const undo = () => {
    const refusal = scope.documentReadRefusal();
    if (refusal) {
      toast.error(refusal);
      return;
    }
    if (scope.inlineEditOpen()) {
      toast.info('Save or cancel the inline text edit before undoing a page change.');
      return;
    }
    if (scope.imageEditOpen()) {
      toast.info('Save or cancel the image edit before undoing a page change.');
      return;
    }
    const step = undoHistory(scope.history, scope.body);
    if (step) restore(parseHtml(step.restore), step.history);
  };

  const redo = () => {
    const refusal = scope.documentReadRefusal();
    if (refusal) {
      toast.error(refusal);
      return;
    }
    if (scope.inlineEditOpen()) {
      toast.info('Save or cancel the inline text edit before redoing a page change.');
      return;
    }
    if (scope.imageEditOpen()) {
      toast.info('Save or cancel the image edit before redoing a page change.');
      return;
    }
    const step = redoHistory(scope.history, scope.body);
    if (step) restore(parseHtml(step.restore), step.history);
  };

  return { commitBlocks, undo, redo };
}

export interface VisualEditPageImportScope {
  refuseDocumentMutation: () => boolean;
  refuseOpenDraftReplacement: () => boolean;
  setPageTitle: (title: string) => void;
  setPageSlug: (slug: string) => void;
  commitBlocks: (blocks: Block[]) => void;
}

/** Import a portable page snapshot in place of the current document. */
export function useVisualEditPageImport(scope: VisualEditPageImportScope) {
  return () => {
    if (scope.refuseDocumentMutation() || scope.refuseOpenDraftReplacement()) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.json,application/json';
    input.onchange = async (event) => {
      const file = (event.target as HTMLInputElement).files?.[0];
      if (!file || scope.refuseDocumentMutation() || scope.refuseOpenDraftReplacement()) return;
      try {
        const parsed = JSON.parse(await file.text()) as {
          title?: string;
          slug?: string;
          blocks?: Block[];
        };
        if (!Array.isArray(parsed.blocks) || parsed.blocks.length === 0) {
          toast.error('Invalid page snapshot: no blocks array found');
          return;
        }
        const blocks = parsed.blocks.map((block) => cloneBlockWithFreshIds(block));
        if (parsed.title) scope.setPageTitle(parsed.title);
        if (parsed.slug) scope.setPageSlug(parsed.slug);
        scope.commitBlocks(blocks);
        toast.success(`Imported ${blocks.length} blocks from page snapshot`);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to import page snapshot JSON');
      }
    };
    input.click();
  };
}
