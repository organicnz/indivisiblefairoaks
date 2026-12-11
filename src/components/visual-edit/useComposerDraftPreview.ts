'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { type Block, serializeBlocks, structuralClassesForBlock } from '@/lib/blocks';
import type { VisualComposerMode, VisualComposerStyles } from '@/types/unified';
import {
  blockInnerHtml,
  compileEffectiveCustomStyle,
  composeDraftBlock,
} from './composer-style-model';
import type { ComposerDraftPreview } from './useComposerPagePreview';

export interface ComposerDraftPreviewOptions {
  /** Whether the panel is on screen. A closed panel paints nothing. */
  open: boolean;
  /** Anything unsaved, design or copy. */
  dirty: boolean;
  designDirty: boolean;
  contentDirty: boolean;
  badgeDirty: boolean;
  inspectorMode: VisualComposerMode;
  /** A batch paints every target; the copy belongs to one block only. */
  isBatchMode: boolean;
  currentBlock: Block | null;
  styles: VisualComposerStyles;
  compiledClassNames: string;
  blockIndex: number | null;
  selectedBlockIndexes: number[];
  /** The page's own reporter. It owns what "preview" means. */
  onPreviewChange?: (draft: ComposerDraftPreview | null) => void;
}

export interface ComposerDraftPreviewState {
  /** The copy the page should show for this draft, or `null` for none. */
  previewContentHtml: string | null;
  /** Tell the page to drop the draft it is painting. */
  clearPreview: () => void;
}

/**
 * The composer's live draft, reported to the page that owns the document.
 *
 * Two halves travel separately. A design that has not been touched stays off
 * the page, so retyping a headline shows the new sentence without also applying
 * the editor's default classes to a block nobody restyled. A badge is design
 * that outputs markup, so it rides with the copy.
 */
export function useComposerDraftPreview({
  open,
  dirty,
  designDirty,
  contentDirty,
  badgeDirty,
  inspectorMode,
  isBatchMode,
  currentBlock,
  styles,
  compiledClassNames,
  blockIndex,
  selectedBlockIndexes,
  onPreviewChange,
}: ComposerDraftPreviewOptions): ComposerDraftPreviewState {
  /*
   * What the live preview paints: the block under edit, or every target of a
   * batch. A ref plus a string key because `selectedBlockIndexes` arrives as a
   * fresh array on most renders, and an effect keyed on its identity would
   * repaint the page on every keystroke elsewhere in the panel.
   */
  const previewIndexes = isBatchMode
    ? selectedBlockIndexes
    : blockIndex !== null
      ? [blockIndex]
      : [];
  const previewIndexesRef = useRef<number[]>(previewIndexes);
  previewIndexesRef.current = previewIndexes;
  const previewIndexKey = previewIndexes.join(',');
  const previewReporterRef = useRef(onPreviewChange);
  previewReporterRef.current = onPreviewChange;

  /**
   * The copy the page should show for this draft.
   *
   * Composed through the same block the save writes, so the sentence, the badge
   * and the markup the operator will get on Apply are one thing rather than two
   * hand-copied shapes. A batch and section mode carry no copy: the batch would
   * otherwise stamp the primary block's text onto every target.
   */
  const previewContentHtml = useMemo(() => {
    if ((!contentDirty && !badgeDirty) || inspectorMode !== 'block' || isBatchMode || !currentBlock)
      return null;
    return blockInnerHtml(serializeBlocks([composeDraftBlock(currentBlock, styles)]));
  }, [contentDirty, badgeDirty, inspectorMode, isBatchMode, currentBlock, styles]);

  /**
   * The root structure a content edit changes, if it changes one.
   *
   * A row is the only block whose Content tab can change the classes on its own
   * root: adding or removing a column changes `cw-row--N`. The copy preview
   * paints the columns, so without this the page would render three columns in
   * the old two-column grid until the save landed. Leaf conversions change the
   * element's tag rather than its classes, which this preview does not replace,
   * so they are deliberately not reported here.
   */
  const previewContentRootClassName = useMemo(() => {
    if (!contentDirty || inspectorMode !== 'block' || isBatchMode || currentBlock?.type !== 'row') {
      return null;
    }
    return structuralClassesForBlock(currentBlock);
  }, [contentDirty, inspectorMode, isBatchMode, currentBlock]);

  /*
   * Report the draft to the page. The cleanup is deliberately not part of this
   * effect: it would fire between two keystrokes, and the page would flash its
   * original design back for a frame before the next one. Clearing is explicit
   * — a clean draft, a closed panel, or unmount.
   */
  // biome-ignore lint/correctness/useExhaustiveDependencies: previewIndexKey is the trigger; the effect reads the live indexes through a ref so the array's identity cannot repaint the page.
  useEffect(() => {
    const report = previewReporterRef.current;
    if (!report) return;
    if (!open || !dirty) {
      report(null);
      return;
    }
    report({
      mode: inspectorMode,
      blockIndexes: previewIndexesRef.current,
      // The save's own input. The preview applies it with `applyBlockShell` and
      // reads the root through `blockRootPresentation`, so a theme or class the
      // page shows here is one the serializer will actually write.
      design: designDirty
        ? {
            customClasses: compiledClassNames,
            // The apply path trims before it persists; the preview matches it,
            // so a whitespace-only style is discarded in both places. Batch
            // mode never carries inline CSS: it belongs to the primary block.
            customStyle: isBatchMode
              ? undefined
              : compileEffectiveCustomStyle(styles, inspectorMode) || undefined,
          }
        : null,
      contentHtml: previewContentHtml,
      contentRootClassName: previewContentRootClassName,
    });
  }, [
    open,
    dirty,
    designDirty,
    inspectorMode,
    compiledClassNames,
    isBatchMode,
    previewIndexKey,
    styles.customStyle,
    previewContentHtml,
    previewContentRootClassName,
  ]);

  useEffect(
    () => () => {
      previewReporterRef.current?.(null);
    },
    []
  );

  const clearPreview = useCallback(() => {
    previewReporterRef.current?.(null);
  }, []);

  return { previewContentHtml, clearPreview };
}
