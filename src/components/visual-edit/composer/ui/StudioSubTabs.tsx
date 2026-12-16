'use client';

import { useState } from 'react';

export type StudioSubTab<T extends string = string> = {
  id: T;
  label: string;
};

export type StudioSubTabsVariant = 'sticky' | 'filter';

const STRIP_CLASS: Record<StudioSubTabsVariant, string> = {
  sticky:
    'sticky top-0 z-10 -mx-5 -mt-5 mb-4 flex border-b border-white/10 bg-slate-950/90 px-3 py-1.5 backdrop-blur-md overflow-x-auto gap-1 text-[11px] no-scrollbar',
  filter: 'flex items-center gap-1 overflow-x-auto pb-1 scrollbar-none border-b border-white/10',
};

const BUTTON_BASE_CLASS: Record<StudioSubTabsVariant, string> = {
  sticky:
    'shrink-0 px-2.5 py-1 rounded-lg font-medium transition-colors focus-visible:ring-1 focus-visible:ring-accent-gold',
  filter:
    'px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider whitespace-nowrap transition-colors cursor-pointer',
};

const BUTTON_STATE_CLASS: Record<StudioSubTabsVariant, { active: string; inactive: string }> = {
  sticky: {
    active: 'bg-accent-gold text-ink-strong font-bold shadow-xs',
    inactive: 'text-slate-400 hover:text-white hover:bg-white/5',
  },
  filter: {
    active: 'bg-accent-gold/20 text-accent-gold border border-accent-gold/40',
    inactive:
      'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10 border border-transparent',
  },
};

type UseStudioSubTabsOptions<T extends string> = {
  initialTab: T;
  activeTab?: T;
  onTabChange?: (tab: T) => void;
};

/**
 * The shared selection contract for the composer studios' sub-tabs.
 *
 * Owns only the active tab selection: the uncontrolled state seeded with
 * `initialTab`, parent-controlled precedence (`activeTab ?? internalTab`) and
 * click dispatch (call `onTabChange` when supplied, otherwise update the
 * internal state).
 *
 * Does not own tab definitions or labels, panel visibility or composition,
 * studio controls, style state or updates, presets, persistence, toast copy or
 * timing, routing or query parameters.
 */
export function useStudioSubTabs<T extends string>({
  initialTab,
  activeTab,
  onTabChange,
}: UseStudioSubTabsOptions<T>) {
  const [internalTab, setInternalTab] = useState<T>(initialTab);
  const currentTab = activeTab ?? internalTab;

  const selectTab = (tab: T) => {
    if (onTabChange) {
      onTabChange(tab);
    } else {
      setInternalTab(tab);
    }
  };

  return { currentTab, selectTab };
}

type StudioSubTabsProps<T extends string> = {
  tabs: readonly StudioSubTab<T>[];
  activeTab: T;
  onTabChange: (tab: T) => void;
  variant?: StudioSubTabsVariant;
};

/**
 * The shared sub-tab strip for the composer studios.
 *
 * Owns the strip chrome for both variants (`sticky` for Typography,
 * Dimensions, Box Model, Code and Motion; `filter` for Section), the button
 * base and active/inactive classes, `type="button"` and click forwarding.
 *
 * Does not own active state or selection rules (use `useStudioSubTabs`), tab
 * definitions or copy, panel visibility or content, studio controls, style
 * state, presets, persistence, routing or any side effects.
 */
export function StudioSubTabs<T extends string>({
  tabs,
  activeTab,
  onTabChange,
  variant = 'sticky',
}: StudioSubTabsProps<T>) {
  return (
    <div className={STRIP_CLASS[variant]}>
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            className={`${BUTTON_BASE_CLASS[variant]} ${
              isActive ? BUTTON_STATE_CLASS[variant].active : BUTTON_STATE_CLASS[variant].inactive
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
