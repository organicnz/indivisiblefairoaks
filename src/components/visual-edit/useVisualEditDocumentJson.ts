'use client';

import { toast } from 'sonner';
import { type Block, nextBlockId } from '@/lib/blocks';
import type { VisualContentRow } from '@/types/unified';

export interface VisualEditDocumentJsonScope {
  blocks: Block[];
  blocksRef: { current: Block[] };
  contentRow: VisualContentRow | null;
  pageTitle: string;
  pageSlug: string;
  pathname: string;
  composerBlockIndex: number | null;
  documentReadRefusal: () => string | null;
  refuseDocumentMutation: () => boolean;
  commitBlocks: (blocks: Block[]) => void;
}

/** Copy, paste and export the page document as JSON. */
export function useVisualEditDocumentJson(scope: VisualEditDocumentJsonScope) {
  const copyBlock = () => {
    const refusal = scope.documentReadRefusal();
    if (refusal) {
      toast.error(refusal);
      return;
    }
    const block =
      scope.composerBlockIndex !== null ? scope.blocksRef.current[scope.composerBlockIndex] : null;
    if (!block) return;
    void navigator.clipboard?.writeText(JSON.stringify(block, null, 2));
    toast.success('Block definition copied to clipboard as JSON');
  };

  const pasteBlock = async () => {
    if (scope.composerBlockIndex === null || scope.refuseDocumentMutation()) return;
    try {
      const text = await navigator.clipboard?.readText();
      if (!text?.trim()) {
        toast.error('Clipboard is empty');
        return;
      }
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object' || !parsed.type) {
        toast.error('Clipboard does not contain a valid block object');
        return;
      }
      const pasted: Block = { ...parsed, id: nextBlockId() };
      const next = [...scope.blocksRef.current];
      next[scope.composerBlockIndex] = pasted;
      scope.commitBlocks(next);
      toast.success(`Replaced block with pasted ${pasted.type} definition`);
    } catch {
      toast.error('Failed to read or parse block JSON from clipboard');
    }
  };

  const exportPage = () => {
    const refusal = scope.documentReadRefusal();
    if (refusal) {
      toast.error(refusal);
      return;
    }
    const payload = {
      version: 1,
      title: scope.contentRow?.title || scope.pageTitle || scope.pathname,
      slug: scope.contentRow?.slug || scope.pageSlug || scope.pathname.replace(/^\//, '') || 'page',
      type: scope.contentRow?.type || 'page',
      status: scope.contentRow?.status || 'draft',
      exportedAt: new Date().toISOString(),
      blocks: scope.blocks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${payload.slug || 'page'}-snapshot-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    toast.success('Page snapshot exported as JSON');
  };

  return { copyBlock, pasteBlock, exportPage };
}
