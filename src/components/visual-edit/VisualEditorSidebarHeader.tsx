'use client';

import { ChevronRight, Keyboard, PenLine } from 'lucide-react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { SidebarTab } from './sidebar-tabs';

const TAB_LABELS: ReadonlyArray<{ tab: SidebarTab; label: string }> = [
  { tab: 'composer', label: 'Studio' },
  { tab: 'blocks', label: 'Blocks' },
  { tab: 'library', label: 'Library' },
];

type VisualEditorSidebarHeaderProps = {
  documentTitle: string;
  documentStatusLabel: string;
  documentStatusDotClass: string;
  sidebarTab: SidebarTab;
  onSelectTab: (tab: SidebarTab) => void;
  onTabKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onOpenShortcuts: () => void;
  onToggleCollapsed: () => void;
};

/** The expanded sidebar header: document status, the one-tab-stop view switcher and window controls. */
export function VisualEditorSidebarHeader({
  documentTitle,
  documentStatusLabel,
  documentStatusDotClass,
  sidebarTab,
  onSelectTab,
  onTabKeyDown,
  onOpenShortcuts,
  onToggleCollapsed,
}: VisualEditorSidebarHeaderProps) {
  return (
    <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-3 py-3">
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          role="status"
          aria-label={documentStatusLabel}
          title={documentStatusLabel}
          className={`size-2 shrink-0 rounded-full ${documentStatusDotClass}`}
        />
        <PenLine size={14} className="shrink-0 text-accent-gold" aria-hidden="true" />
        <span className="truncate text-xs font-black uppercase tracking-wider text-white">
          {documentTitle}
        </span>
      </div>
      <div
        role="tablist"
        aria-label="Editor views"
        aria-orientation="horizontal"
        onKeyDown={onTabKeyDown}
        className="flex items-center gap-1 bg-white/10 rounded-lg p-0.5 text-[10px] font-bold"
      >
        {TAB_LABELS.map(({ tab, label }) => {
          const selected = sidebarTab === tab;
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`sidebar-tab-button-${tab}`}
              aria-selected={selected}
              aria-controls={`sidebar-tab-${tab}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => onSelectTab(tab)}
              className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer touch-manipulation focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent-gold ${
                selected ? 'bg-accent-gold text-ink-strong' : 'text-slate-300 hover:text-white'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => void onOpenShortcuts()}
          title="Keyboard shortcuts cheat sheet"
          aria-label="Keyboard shortcuts cheat sheet"
          className="shrink-0 rounded-full bg-white/10 p-1.5 text-white hover:bg-white/20 cursor-pointer touch-manipulation focus-visible:ring-1 focus-visible:ring-accent-gold"
        >
          <Keyboard size={14} />
        </button>
        <button
          type="button"
          onClick={onToggleCollapsed}
          title="Collapse Visual Editor Sidebar"
          aria-label="Collapse Visual Editor Sidebar"
          className="shrink-0 rounded-full bg-white/10 p-1.5 text-white hover:bg-white/20 cursor-pointer touch-manipulation focus-visible:ring-1 focus-visible:ring-accent-gold"
        >
          <ChevronRight size={14} />
        </button>
      </div>
    </div>
  );
}
