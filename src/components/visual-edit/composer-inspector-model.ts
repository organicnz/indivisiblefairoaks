import type { VisualComposerTab } from '@/types/unified';

const MARGIN_VERTICAL = ['', 'my-2', 'my-4', 'my-6', 'my-8', 'my-12'] as const;
const MARGIN_HORIZONTAL = ['', 'mx-2', 'mx-4', 'mx-6', 'mx-auto'] as const;
const PADDING_VERTICAL = ['', 'p-2', 'p-4', 'p-6', 'p-8', 'p-12'] as const;
const PADDING_HORIZONTAL = ['', 'px-2', 'px-4', 'px-6', 'px-8', 'px-12'] as const;

function cycleValue(current: string, sequence: readonly string[]): string {
  const idx = sequence.indexOf(current);
  return sequence[(idx + 1) % sequence.length] || '';
}

/** Cycle a vertical or horizontal margin utility through its fixed sequence. */
export function cycleMarginValue(
  current: string,
  axis: 'vertical' | 'horizontal' = 'vertical'
): string {
  return cycleValue(current, axis === 'horizontal' ? MARGIN_HORIZONTAL : MARGIN_VERTICAL);
}

/** Cycle a vertical or horizontal padding utility through its fixed sequence. */
export function cyclePaddingValue(
  current: string,
  axis: 'vertical' | 'horizontal' = 'vertical'
): string {
  return cycleValue(current, axis === 'horizontal' ? PADDING_HORIZONTAL : PADDING_VERTICAL);
}

/** Batch styling is design-only; body copy and code stay per block. */
export function excludedInspectorTabs(isBatchMode: boolean): VisualComposerTab[] {
  return isBatchMode ? ['content', 'code'] : [];
}

/** Keep only the inspector tabs that the active mode offers. */
export function visibleInspectorTabs<T extends { id: string }>(
  tabs: readonly T[],
  excludedTabs: readonly VisualComposerTab[]
): T[] {
  return tabs.filter((tab) => !excludedTabs.includes(tab.id as VisualComposerTab));
}

/** The tab that still exists when batch mode hides the active tab. */
export function batchFallbackTab(excludedTabs: readonly VisualComposerTab[]): VisualComposerTab {
  return excludedTabs.includes('content') ? 'presets' : 'design';
}

/** Blocks the batch was opened for that are no longer on the page. */
export function removedBatchTargetCount(
  expectedSelectedCount: number,
  selectedCount: number
): number {
  return Math.max(0, expectedSelectedCount - selectedCount);
}

/** The anchor id being typed is one another block already owns. */
export function hasAnchorIdConflict(
  anchorIdValue: string,
  takenAnchorIds: readonly string[]
): boolean {
  return (
    anchorIdValue.length > 0 &&
    takenAnchorIds.some((id) => id.toLowerCase() === anchorIdValue.toLowerCase())
  );
}
