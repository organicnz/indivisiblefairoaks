'use client';

import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  Activity,
  Database,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  History,
  Layers,
  ListTree,
  type LucideIcon,
  Monitor,
  Moon,
  PenLine,
  Redo2,
  RotateCw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Tablet,
  Type,
  Undo2,
  UsersRound,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { BLOCK_ICONS } from '@/components/editor/blocks/block-icons';
import type { InsertableBlockType } from '@/lib/blocks';
import {
  buildVisualEditCommands,
  type VisualEditCommandGlyph,
  type VisualEditCommandIcon,
  type VisualEditCommandPaletteProps,
  type VisualEditLiveDataPoint,
} from './command-palette-catalog';
import { scanLiveVisualDataPoints, spotlightVisualDataPoint } from './command-palette-dom';
import { filterVisualEditCommands, groupVisualEditCommands } from './command-palette-query';

export interface CommandPaletteProps extends VisualEditCommandPaletteProps {
  open: boolean;
}

const COMMAND_GLYPHS = {
  activity: Activity,
  database: Database,
  download: Download,
  eye: Eye,
  'eye-off': EyeOff,
  'folder-open': FolderOpen,
  history: History,
  layers: Layers,
  'list-tree': ListTree,
  monitor: Monitor,
  moon: Moon,
  'pen-line': PenLine,
  redo: Redo2,
  'rotate-cw': RotateCw,
  settings: Settings,
  'shield-check': ShieldCheck,
  'sliders-horizontal': SlidersHorizontal,
  smartphone: Smartphone,
  sparkles: Sparkles,
  sun: Sun,
  tablet: Tablet,
  type: Type,
  undo: Undo2,
  'users-round': UsersRound,
  x: X,
} satisfies Record<VisualEditCommandGlyph, LucideIcon>;

function renderCommandIcon(icon: VisualEditCommandIcon) {
  if (icon.kind === 'block') {
    const Icon =
      icon.blockType === 'row' ? Layers : BLOCK_ICONS[icon.blockType as InsertableBlockType];
    return <Icon size={16} className={icon.className} />;
  }
  const Icon = COMMAND_GLYPHS[icon.glyph];
  return <Icon size={16} className={icon.className} />;
}

export function CommandPalette({
  open,
  onOpenChange,
  sections,
  onSelectSection,
  onAddNewBlock,
  onSave,
  canSave,
  saveBlockedReason,
  onUndo,
  canUndo,
  onRedo,
  canRedo,
  viewportMode,
  onSetViewportMode,
  onRotateOrientation,
  deviceOrientation,
  themeMode,
  onCycleTheme,
  showBadges,
  onToggleBadges,
  showFrames,
  onToggleFrames,
  showInspector,
  onToggleInspector,
  onOpenMedia,
  onOpenSettings,
  onOpenRevisions,
  onOpenCrm,
  onOpenShortcuts,
  onOpenDiagnostics,
  onOpenDataPoints,
  onOpenA11yAuditor,
  onOpenDiff,
  onOpenVisualComposer,
  onOpenBlockLibrary,
  onOpenNavigator,
  onExportJson,
  onExit,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const titleId = useId();

  // Scan for live DataPoints in DOM
  const [liveDataPoints, setLiveDataPoints] = useState<VisualEditLiveDataPoint[]>([]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setSelectedIndex(0);
      return;
    }

    setLiveDataPoints(scanLiveVisualDataPoints());
  }, [open]);

  const handleSelectDataPoint = useCallback((name: string) => {
    spotlightVisualDataPoint(name);
  }, []);

  // Build command catalogue
  const allCommands = useMemo(
    () =>
      buildVisualEditCommands({
        sections,
        liveDataPoints,
        canSave,
        saveBlockedReason,
        canUndo,
        canRedo,
        viewportMode,
        deviceOrientation,
        themeMode,
        showBadges,
        showFrames,
        showInspector,
        onOpenChange,
        onSelectSection,
        onAddNewBlock,
        onSave,
        onUndo,
        onRedo,
        onSetViewportMode,
        onRotateOrientation,
        onCycleTheme,
        onToggleBadges,
        onToggleFrames,
        onToggleInspector,
        onOpenMedia,
        onOpenSettings,
        onOpenRevisions,
        onOpenCrm,
        onOpenShortcuts,
        onOpenDiagnostics,
        onOpenDataPoints,
        onOpenA11yAuditor,
        onOpenDiff,
        onOpenVisualComposer,
        onOpenBlockLibrary,
        onOpenNavigator,
        onExportJson,
        onExit,
        onSelectDataPoint: handleSelectDataPoint,
      }),
    [
      canSave,
      saveBlockedReason,
      canUndo,
      canRedo,
      showInspector,
      showBadges,
      showFrames,
      themeMode,
      viewportMode,
      deviceOrientation,
      sections,
      liveDataPoints,
      onSave,
      onUndo,
      onRedo,
      onToggleInspector,
      onToggleBadges,
      onToggleFrames,
      onCycleTheme,
      onOpenMedia,
      onOpenSettings,
      onOpenRevisions,
      onOpenCrm,
      onOpenDiagnostics,
      onExportJson,
      onOpenShortcuts,
      onExit,
      onSetViewportMode,
      onRotateOrientation,
      onAddNewBlock,
      onSelectSection,
      onOpenChange,
      onOpenDataPoints,
      onOpenA11yAuditor,
      onOpenDiff,
      onOpenVisualComposer,
      onOpenBlockLibrary,
      onOpenNavigator,
      handleSelectDataPoint,
    ]
  );

  // Filter commands by query
  const filteredCommands = useMemo(
    () => filterVisualEditCommands(allCommands, query),
    [allCommands, query]
  );

  // Keyboard navigation
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % Math.max(1, filteredCommands.length));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex(
          (prev) => (prev - 1 + filteredCommands.length) % Math.max(1, filteredCommands.length)
        );
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const selected = filteredCommands[selectedIndex];
        if (selected) selected.run();
      } else if (e.key === 'Escape') {
        onOpenChange(false);
      }
    },
    [filteredCommands, selectedIndex, onOpenChange]
  );

  // Keep selected in view
  useEffect(() => {
    if (!listRef.current) return;
    const items = listRef.current.querySelectorAll('[data-command-item]');
    const active = items[selectedIndex] as HTMLElement | undefined;
    if (active) {
      active.scrollIntoView({ block: 'nearest' });
    }
  }, [selectedIndex]);

  // Group commands by category for display
  const groupedCategories = useMemo(
    () => groupVisualEditCommands(filteredCommands),
    [filteredCommands]
  );

  let globalIndexCounter = -1;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[150] bg-black/70 backdrop-blur-md animate-in fade-in-0 duration-200" />
        <DialogPrimitive.Content
          aria-labelledby={titleId}
          className="fixed left-1/2 top-[16%] z-[160] w-full max-w-2xl -translate-x-1/2 rounded-3xl border border-white/20 bg-slate-950/95 p-0 text-white shadow-2xl backdrop-blur-2xl duration-200 animate-in fade-in-0 zoom-in-95 overflow-hidden overscroll-contain"
          onKeyDown={handleKeyDown}
        >
          {/* Header & Search Input */}
          <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
            <Search size={18} className="text-accent-gold shrink-0 animate-pulse" />
            <input
              ref={inputRef}
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelectedIndex(0);
              }}
              placeholder="Search blocks, data points, or type an action… (Esc to close)"
              className="flex-1 bg-transparent text-sm font-medium text-white placeholder:text-white/40 focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="rounded-md p-1 text-slate-400 hover:text-white focus-visible:ring-1 focus-visible:ring-accent-gold"
                aria-label="Clear search"
              >
                <X size={14} />
              </button>
            )}
            <kbd className="hidden sm:inline-block rounded-md border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-mono text-slate-300">
              ESC
            </kbd>
          </div>

          <DialogPrimitive.Title id={titleId} className="sr-only">
            Visual Editor Command Palette
          </DialogPrimitive.Title>

          {/* Results List */}
          <div
            ref={listRef}
            className="max-h-[60vh] overflow-y-auto overscroll-contain p-2 space-y-4"
          >
            {groupedCategories.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">
                No matching actions, sections, or data points found for &ldquo;{query}&rdquo;
              </div>
            ) : (
              groupedCategories.map(([category, items]) => (
                <div key={category} className="space-y-1">
                  <div className="px-3 pt-2 pb-1 text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center justify-between">
                    <span>{category}</span>
                    <span className="font-mono text-[9px] text-slate-400">
                      {items.length} {items.length === 1 ? 'item' : 'items'}
                    </span>
                  </div>
                  {items.map((item) => {
                    globalIndexCounter += 1;
                    const itemIndex = globalIndexCounter;
                    const isSelected = itemIndex === selectedIndex;
                    return (
                      <button
                        key={item.id}
                        data-command-item="true"
                        type="button"
                        onClick={item.run}
                        onMouseEnter={() => setSelectedIndex(itemIndex)}
                        className={`flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-accent-gold ${
                          isSelected
                            ? 'bg-accent-gold/20 text-white border border-accent-gold/40'
                            : 'text-slate-200 hover:bg-white/5 border border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div
                            className={`p-1.5 rounded-xl shrink-0 ${
                              isSelected ? 'bg-accent-gold/30' : 'bg-white/10'
                            }`}
                          >
                            {renderCommandIcon(item.icon)}
                          </div>
                          <div className="min-w-0">
                            <p className="font-bold text-white truncate">{item.title}</p>
                            {item.subtitle && (
                              <p className="text-[11px] text-slate-300 truncate">{item.subtitle}</p>
                            )}
                          </div>
                        </div>
                        {item.shortcut && (
                          <kbd
                            className={`rounded-md border px-2 py-0.5 text-[10px] font-mono font-bold shrink-0 ${
                              isSelected
                                ? 'border-accent-gold/40 bg-accent-gold/20 text-accent-gold'
                                : 'border-white/10 bg-white/5 text-slate-300'
                            }`}
                          >
                            {item.shortcut}
                          </kbd>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </div>

          {/* Footer Bar */}
          <div className="flex items-center justify-between border-t border-white/10 bg-white/[0.02] px-5 py-2.5 text-[11px] text-slate-300">
            <div className="flex items-center gap-4">
              <span>
                <kbd className="font-mono text-slate-200">↑↓</kbd> navigate
              </span>
              <span>
                <kbd className="font-mono text-slate-200">↵</kbd> select
              </span>
              <span>
                <kbd className="font-mono text-slate-200">esc</kbd> close
              </span>
            </div>
            <div className="flex items-center gap-1.5 font-medium">
              <Sparkles size={12} className="text-accent-gold" />
              <span>Indivisible Studio Pro</span>
            </div>
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
