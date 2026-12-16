'use client';

import type { VisualComposerDimensionsTab, VisualComposerStyles } from '@/types/unified';
import {
  DimensionsBehaviorStudio,
  DimensionsFlexStudio,
  DimensionsPositioningStudio,
  DimensionsSizingStudio,
} from './dimensions';
import { StudioSubTabs, useStudioSubTabs } from './ui';

export {
  DimensionsBehaviorStudio,
  DimensionsFlexStudio,
  DimensionsPositioningStudio,
  DimensionsSizingStudio,
};

export type DimensionsStudioTab = VisualComposerDimensionsTab;

export const DIMENSIONS_STUDIO_TABS: readonly {
  id: VisualComposerDimensionsTab;
  label: string;
}[] = [
  { id: 'all', label: 'All Dimensions' },
  { id: 'sizing', label: 'Sizing & Bounds' },
  { id: 'flex', label: 'Flexbox Flow' },
  { id: 'position', label: 'Position & Insets' },
  { id: 'behavior', label: 'Behavior & Cursor' },
] as const;

export interface LayoutDimensionsStudioProps {
  styles: VisualComposerStyles;
  setStyles: React.Dispatch<React.SetStateAction<VisualComposerStyles>>;
  activeDimensionsTab?: VisualComposerDimensionsTab;
  onDimensionsTabChange?: (tab: VisualComposerDimensionsTab) => void;
  layoutDisplaySelectId?: string;
  layoutMaxWidthSelectId?: string;
  layoutWidthSelectId?: string;
  layoutMinWidthSelectId?: string;
  layoutHeightSelectId?: string;
  layoutMinHeightSelectId?: string;
  layoutMaxHeightSelectId?: string;
  layoutFlexDirSelectId?: string;
  layoutJustifySelectId?: string;
  layoutAlignSelectId?: string;
  layoutFlexWrapSelectId?: string;
  layoutAlignSelfSelectId?: string;
  layoutOrderSelectId?: string;
  layoutFlexGrowSelectId?: string;
  layoutFlexShrinkSelectId?: string;
  layoutAspectRatioSelectId?: string;
  layoutObjectFitSelectId?: string;
  layoutPositionSelectId?: string;
  layoutZIndexSelectId?: string;
  layoutOverflowSelectId?: string;
  layoutInsetSelectId?: string;
  layoutTopSelectId?: string;
  layoutBottomSelectId?: string;
  layoutLeftSelectId?: string;
  layoutRightSelectId?: string;
  layoutCursorSelectId?: string;
  layoutVisibilitySelectId?: string;
  layoutPointerEventsSelectId?: string;
  layoutUserSelectSelectId?: string;
}

export function LayoutDimensionsStudio({
  styles,
  setStyles,
  activeDimensionsTab,
  onDimensionsTabChange,
  layoutDisplaySelectId,
  layoutMaxWidthSelectId,
  layoutWidthSelectId,
  layoutMinWidthSelectId,
  layoutHeightSelectId,
  layoutMinHeightSelectId,
  layoutMaxHeightSelectId,
  layoutFlexDirSelectId,
  layoutJustifySelectId,
  layoutAlignSelectId,
  layoutFlexWrapSelectId,
  layoutAlignSelfSelectId,
  layoutOrderSelectId,
  layoutFlexGrowSelectId,
  layoutFlexShrinkSelectId,
  layoutAspectRatioSelectId,
  layoutObjectFitSelectId,
  layoutPositionSelectId,
  layoutZIndexSelectId,
  layoutOverflowSelectId,
  layoutInsetSelectId,
  layoutTopSelectId,
  layoutBottomSelectId,
  layoutLeftSelectId,
  layoutRightSelectId,
  layoutCursorSelectId,
  layoutVisibilitySelectId,
  layoutPointerEventsSelectId,
  layoutUserSelectSelectId,
}: LayoutDimensionsStudioProps) {
  const { currentTab, selectTab } = useStudioSubTabs({
    initialTab: 'all',
    activeTab: activeDimensionsTab,
    onTabChange: onDimensionsTabChange,
  });

  return (
    <div className="space-y-4">
      {/* Sub-tab Navigation Bar for Dimensions Studio */}
      <StudioSubTabs tabs={DIMENSIONS_STUDIO_TABS} activeTab={currentTab} onTabChange={selectTab} />

      {/* ── 1. Sizing, Flow & Aspect Ratios ── */}
      {(currentTab === 'all' || currentTab === 'sizing') && (
        <DimensionsSizingStudio
          styles={styles}
          setStyles={setStyles}
          layoutDisplaySelectId={layoutDisplaySelectId}
          layoutMaxWidthSelectId={layoutMaxWidthSelectId}
          layoutWidthSelectId={layoutWidthSelectId}
          layoutMinWidthSelectId={layoutMinWidthSelectId}
          layoutHeightSelectId={layoutHeightSelectId}
          layoutMinHeightSelectId={layoutMinHeightSelectId}
          layoutMaxHeightSelectId={layoutMaxHeightSelectId}
          layoutAspectRatioSelectId={layoutAspectRatioSelectId}
          layoutObjectFitSelectId={layoutObjectFitSelectId}
        />
      )}

      {/* ── 2. Flexbox Flow & Alignment ── */}
      {(currentTab === 'all' || currentTab === 'flex') && (
        <DimensionsFlexStudio
          styles={styles}
          setStyles={setStyles}
          layoutFlexDirSelectId={layoutFlexDirSelectId}
          layoutJustifySelectId={layoutJustifySelectId}
          layoutAlignSelectId={layoutAlignSelectId}
          layoutFlexWrapSelectId={layoutFlexWrapSelectId}
          layoutAlignSelfSelectId={layoutAlignSelfSelectId}
          layoutOrderSelectId={layoutOrderSelectId}
          layoutFlexGrowSelectId={layoutFlexGrowSelectId}
          layoutFlexShrinkSelectId={layoutFlexShrinkSelectId}
        />
      )}

      {/* ── 3. Positioning, Offsets & Layering ── */}
      {(currentTab === 'all' || currentTab === 'position') && (
        <DimensionsPositioningStudio
          styles={styles}
          setStyles={setStyles}
          layoutPositionSelectId={layoutPositionSelectId}
          layoutZIndexSelectId={layoutZIndexSelectId}
          layoutOverflowSelectId={layoutOverflowSelectId}
          layoutInsetSelectId={layoutInsetSelectId}
          layoutTopSelectId={layoutTopSelectId}
          layoutBottomSelectId={layoutBottomSelectId}
          layoutLeftSelectId={layoutLeftSelectId}
          layoutRightSelectId={layoutRightSelectId}
        />
      )}

      {/* ── 4. Interaction Behavior, Pointer & Cursors ── */}
      {(currentTab === 'all' || currentTab === 'behavior') && (
        <DimensionsBehaviorStudio
          styles={styles}
          setStyles={setStyles}
          layoutCursorSelectId={layoutCursorSelectId}
          layoutVisibilitySelectId={layoutVisibilitySelectId}
          layoutPointerEventsSelectId={layoutPointerEventsSelectId}
          layoutUserSelectSelectId={layoutUserSelectSelectId}
        />
      )}
    </div>
  );
}
