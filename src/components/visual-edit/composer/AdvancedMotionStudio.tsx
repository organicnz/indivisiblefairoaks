'use client';

import type { VisualComposerMotionTab, VisualComposerStyles } from '@/types/unified';
import {
  MotionAdvancedStudio,
  MotionEntranceStudio,
  MotionHoverStudio,
  MotionTimingStudio,
} from './motion';
import { StudioSection, StudioSubTabs, useStudioSubTabs } from './ui';

export { MotionAdvancedStudio, MotionEntranceStudio, MotionHoverStudio, MotionTimingStudio };

export type AdvancedMotionStudioTab = VisualComposerMotionTab;

export const MOTION_STUDIO_TABS: readonly {
  id: VisualComposerMotionTab;
  label: string;
}[] = [
  { id: 'all', label: 'All Motion' },
  { id: 'entrance', label: 'Entrance' },
  { id: 'hover', label: 'Hover Effects' },
  { id: 'timing', label: 'Timing & Curves' },
  { id: 'advanced', label: 'Anchor & CSS' },
] as const;

export interface AdvancedMotionStudioProps {
  styles: VisualComposerStyles;
  setStyles: React.Dispatch<React.SetStateAction<VisualComposerStyles>>;
  activeMotionTab?: VisualComposerMotionTab;
  onMotionTabChange?: (tab: VisualComposerMotionTab) => void;
  motionEntranceSelectId?: string;
  motionHoverSelectId?: string;
  motionHoverScaleSelectId?: string;
  motionHoverLiftSelectId?: string;
  motionHoverRotateSelectId?: string;
  motionDurationSelectId?: string;
  motionDelaySelectId?: string;
  motionHoverGlowSelectId?: string;
  motionTimingSelectId?: string;
  motionHoverBorderSelectId?: string;
  motionHoverShadowSelectId?: string;
  motionHoverBgSelectId?: string;
  motionHoverTextColorSelectId?: string;
  anchorIdInputId?: string;
  compiledClassNames?: string;
}

export function AdvancedMotionStudio({
  styles,
  setStyles,
  activeMotionTab,
  onMotionTabChange,
  motionEntranceSelectId,
  motionHoverSelectId,
  motionHoverScaleSelectId,
  motionHoverLiftSelectId,
  motionHoverRotateSelectId,
  motionDurationSelectId,
  motionDelaySelectId,
  motionHoverGlowSelectId,
  motionTimingSelectId,
  motionHoverBorderSelectId,
  motionHoverShadowSelectId,
  motionHoverBgSelectId,
  motionHoverTextColorSelectId,
  anchorIdInputId,
  compiledClassNames,
}: AdvancedMotionStudioProps) {
  const { currentTab, selectTab } = useStudioSubTabs({
    initialTab: 'all',
    activeTab: activeMotionTab,
    onTabChange: onMotionTabChange,
  });

  return (
    <div className="space-y-4">
      {/* Sub-tab Navigation Bar for Motion Studio */}
      <StudioSubTabs tabs={MOTION_STUDIO_TABS} activeTab={currentTab} onTabChange={selectTab} />

      {/* 1. Motion & Animation Transitions */}
      {(currentTab === 'all' ||
        currentTab === 'entrance' ||
        currentTab === 'hover' ||
        currentTab === 'timing') && (
        <StudioSection title="Motion & Animation Transitions" badge="Dynamics">
          {(currentTab === 'all' || currentTab === 'entrance') && (
            <MotionEntranceStudio
              styles={styles}
              setStyles={setStyles}
              motionEntranceSelectId={motionEntranceSelectId}
              motionDelaySelectId={motionDelaySelectId}
            />
          )}

          {(currentTab === 'all' || currentTab === 'hover') && (
            <MotionHoverStudio
              styles={styles}
              setStyles={setStyles}
              motionHoverSelectId={motionHoverSelectId}
              motionHoverScaleSelectId={motionHoverScaleSelectId}
              motionHoverLiftSelectId={motionHoverLiftSelectId}
              motionHoverRotateSelectId={motionHoverRotateSelectId}
              motionHoverGlowSelectId={motionHoverGlowSelectId}
              motionHoverBorderSelectId={motionHoverBorderSelectId}
              motionHoverShadowSelectId={motionHoverShadowSelectId}
              motionHoverBgSelectId={motionHoverBgSelectId}
              motionHoverTextColorSelectId={motionHoverTextColorSelectId}
            />
          )}

          {(currentTab === 'all' || currentTab === 'timing') && (
            <MotionTimingStudio
              styles={styles}
              setStyles={setStyles}
              motionDurationSelectId={motionDurationSelectId}
              motionTimingSelectId={motionTimingSelectId}
            />
          )}
        </StudioSection>
      )}

      {/* 2. Anchor ID, Responsive Device Matrix & Compiled Class Names */}
      {(currentTab === 'all' || currentTab === 'advanced') && (
        <MotionAdvancedStudio
          styles={styles}
          setStyles={setStyles}
          anchorIdInputId={anchorIdInputId}
          compiledClassNames={compiledClassNames}
        />
      )}
    </div>
  );
}
