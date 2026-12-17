// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  batchFallbackTab,
  cycleMarginValue,
  cyclePaddingValue,
  excludedInspectorTabs,
  hasAnchorIdConflict,
  removedBatchTargetCount,
  visibleInspectorTabs,
} from '@/components/visual-edit/composer-inspector-model';

describe('composer inspector model', () => {
  it('cycles margin and padding through the fixed sequences and wraps on the last value', () => {
    expect(cycleMarginValue('')).toBe('my-2');
    expect(cycleMarginValue('my-12')).toBe('');
    expect(cycleMarginValue('', 'horizontal')).toBe('mx-2');
    expect(cycleMarginValue('mx-auto', 'horizontal')).toBe('');
    expect(cycleMarginValue('unknown')).toBe('');
    expect(cyclePaddingValue('')).toBe('p-2');
    expect(cyclePaddingValue('p-12')).toBe('');
    expect(cyclePaddingValue('', 'horizontal')).toBe('px-2');
    expect(cyclePaddingValue('px-12', 'horizontal')).toBe('');
  });

  it('hides content and code only in batch mode and filters visible tabs', () => {
    expect(excludedInspectorTabs(false)).toEqual([]);
    expect(excludedInspectorTabs(true)).toEqual(['content', 'code']);
    const tabs = [
      { id: 'content', label: 'Content' },
      { id: 'design', label: 'Design' },
      { id: 'code', label: 'Code' },
    ];
    expect(visibleInspectorTabs(tabs, excludedInspectorTabs(true)).map((tab) => tab.id)).toEqual([
      'design',
    ]);
    expect(visibleInspectorTabs(tabs, excludedInspectorTabs(false))).toHaveLength(3);
    expect(batchFallbackTab(['content', 'code'])).toBe('presets');
    expect(batchFallbackTab(['design'])).toBe('design');
  });

  it('reports removed batch targets and case-insensitive anchor conflicts', () => {
    expect(removedBatchTargetCount(4, 2)).toBe(2);
    expect(removedBatchTargetCount(2, 4)).toBe(0);
    expect(hasAnchorIdConflict('', ['hero'])).toBe(false);
    expect(hasAnchorIdConflict('Hero', ['hero', 'other'])).toBe(true);
    expect(hasAnchorIdConflict('hero', ['other'])).toBe(false);
  });
});
