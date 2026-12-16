'use client';

import type { Block } from '@/lib/blocks';
import type { VisualComposerBoxModelTab, VisualComposerStyles } from '@/types/unified';
import { BlockBackgroundStudio } from './BlockBackgroundStudio';
import { BordersStudio } from './BordersStudio';
import {
  BoxModelSpacingStudio,
  MultiColumnLayoutStudio,
  ResponsiveVisibilityStudio,
} from './box-model';
import { CSSFiltersStudio } from './CSSFiltersStudio';
import { LayoutDimensionsStudio } from './LayoutDimensionsStudio';
import { TransformsStudio } from './TransformsStudio';
import { StudioSubTabs, useStudioSubTabs } from './ui';

export type BoxModelStudioTab = VisualComposerBoxModelTab;

export const BOX_MODEL_STUDIO_TABS: readonly {
  id: VisualComposerBoxModelTab;
  label: string;
}[] = [
  { id: 'all', label: 'All Controls' },
  { id: 'spacing', label: 'Spacing & Box' },
  { id: 'layout', label: 'Grid & Cols' },
  { id: 'borders', label: 'Borders' },
  { id: 'background', label: 'Atmosphere' },
  { id: 'sizing', label: 'Dimensions' },
  { id: 'filters', label: 'Filters' },
  { id: 'transforms', label: '3D Tilt' },
  { id: 'responsive', label: 'Visibility' },
] as const;

export interface BoxModelStudioProps {
  styles: VisualComposerStyles;
  setStyles: React.Dispatch<React.SetStateAction<VisualComposerStyles>>;
  currentBlock: Block;
  isSidesLinked: boolean;
  setIsSidesLinked: React.Dispatch<React.SetStateAction<boolean>>;
  cycleMarginValue: (current: string, axis?: 'vertical' | 'horizontal') => string;
  cyclePaddingValue: (current: string, axis?: 'vertical' | 'horizontal') => string;
  activeSubTab?: VisualComposerBoxModelTab;
  onSubTabChange?: (tab: VisualComposerBoxModelTab) => void;
  marginSelectId?: string;
  paddingSelectId?: string;
  layoutColumnsSelectId?: string;
  layoutMaxWidthSelectId?: string;
  radiusSelectId?: string;
  borderWidthSelectId?: string;
  borderStyleSelectId?: string;
  borderSideSelectId?: string;
  bgThemeSelectId?: string;
  shadowSelectId?: string;
  blockThemeModeSelectId?: string;
}

export function BoxModelStudio({
  styles,
  setStyles,
  currentBlock,
  isSidesLinked,
  setIsSidesLinked,
  cycleMarginValue,
  cyclePaddingValue,
  activeSubTab,
  onSubTabChange,
  marginSelectId,
  paddingSelectId,
  layoutColumnsSelectId,
  layoutMaxWidthSelectId,
  radiusSelectId,
  borderWidthSelectId,
  borderStyleSelectId,
  borderSideSelectId,
  bgThemeSelectId,
  shadowSelectId,
  blockThemeModeSelectId,
}: BoxModelStudioProps) {
  const { currentTab, selectTab } = useStudioSubTabs({
    initialTab: 'all',
    activeTab: activeSubTab,
    onTabChange: onSubTabChange,
  });

  return (
    <div className="space-y-4">
      {/* Sub-tab Navigation Bar for Box Model Studio */}
      <StudioSubTabs tabs={BOX_MODEL_STUDIO_TABS} activeTab={currentTab} onTabChange={selectTab} />

      {/* ── 1. Spacing & Interactive 2D Box Model Diagram ── */}
      {(currentTab === 'all' || currentTab === 'spacing') && (
        <BoxModelSpacingStudio
          styles={styles}
          setStyles={setStyles}
          currentBlock={currentBlock}
          isSidesLinked={isSidesLinked}
          setIsSidesLinked={setIsSidesLinked}
          cycleMarginValue={cycleMarginValue}
          cyclePaddingValue={cyclePaddingValue}
          marginSelectId={marginSelectId}
          paddingSelectId={paddingSelectId}
        />
      )}

      {/* ── 2. Layout Grid & Columns ── */}
      {(currentTab === 'all' || currentTab === 'layout') && (
        <MultiColumnLayoutStudio
          styles={styles}
          setStyles={setStyles}
          layoutColumnsSelectId={layoutColumnsSelectId}
          layoutMaxWidthSelectId={layoutMaxWidthSelectId}
        />
      )}

      {/* ── 3. Border & Corner Radius Studio ── */}
      {(currentTab === 'all' || currentTab === 'borders') && (
        <BordersStudio
          styles={styles}
          setStyles={setStyles}
          radiusSelectId={radiusSelectId}
          borderWidthSelectId={borderWidthSelectId}
          borderStyleSelectId={borderStyleSelectId}
          borderSideSelectId={borderSideSelectId}
        />
      )}

      {/* ── 4. Background & Elevation Studio ── */}
      {(currentTab === 'all' || currentTab === 'background') && (
        <BlockBackgroundStudio
          styles={styles}
          setStyles={setStyles}
          bgThemeSelectId={bgThemeSelectId}
          shadowSelectId={shadowSelectId}
          blockThemeModeSelectId={blockThemeModeSelectId}
          showBadge={currentBlock.type !== 'row'}
        />
      )}

      {/* ── 5. Layout, Display & Sizing Studio ── */}
      {(currentTab === 'all' || currentTab === 'sizing') && (
        <LayoutDimensionsStudio styles={styles} setStyles={setStyles} />
      )}

      {/* ── 6. Glassmorphism & Visual Effects ── */}
      {(currentTab === 'all' || currentTab === 'filters') && (
        <CSSFiltersStudio styles={styles} setStyles={setStyles} />
      )}

      {/* ── 7. Transforms & 3D Tilt Studio ── */}
      {(currentTab === 'all' || currentTab === 'transforms') && (
        <TransformsStudio styles={styles} setStyles={setStyles} />
      )}

      {/* ── 8. Responsive Device Visibility (Pro) ── */}
      {(currentTab === 'all' || currentTab === 'responsive') && (
        <ResponsiveVisibilityStudio styles={styles} setStyles={setStyles} />
      )}
    </div>
  );
}
