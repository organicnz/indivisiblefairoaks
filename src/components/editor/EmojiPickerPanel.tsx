'use client';

import { DismissableLayerBranch } from '@radix-ui/react-dismissable-layer';
import { Search, X } from 'lucide-react';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';
import { EMOJI_GROUPS, type EmojiEntry, type EmojiGroupId } from '@/lib/editor/emoji';
import { cn } from '@/lib/utils';
import { EDITOR_EMOJI_PICKER_Z_INDEX, EMOJI_PICKER_PANEL_WIDTH } from './emoji-picker-panel';

type EmojiPickerPanelProps = {
  panelId: string;
  setPanelRef: (node: HTMLDivElement | null) => void;
  panelStyle: CSSProperties | null;
  searchRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (value: string) => void;
  group: EmojiGroupId | 'recents';
  onSelectGroup: (group: EmojiGroupId | 'recents') => void;
  recents: EmojiEntry[];
  entries: EmojiEntry[];
  onSearchKeyDown: (event: ReactKeyboardEvent<HTMLInputElement>) => void;
  onPanelKeyDown: (event: ReactKeyboardEvent<HTMLDivElement>) => void;
  onOptionKeyDown: (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => void;
  onSelectEntry: (entry: EmojiEntry) => void;
  onClose: () => void;
};

/** The portalled emoji picker panel: search, categories, grid and footer. */
export function EmojiPickerPanel({
  panelId,
  setPanelRef,
  panelStyle,
  searchRef,
  query,
  onQueryChange,
  group,
  onSelectGroup,
  recents,
  entries,
  onSearchKeyDown,
  onPanelKeyDown,
  onOptionKeyDown,
  onSelectEntry,
  onClose,
}: EmojiPickerPanelProps) {
  return (
    <DismissableLayerBranch
      ref={setPanelRef}
      id={panelId}
      role="dialog"
      aria-label="Emoji picker"
      data-emoji-picker="true"
      onKeyDown={onPanelKeyDown}
      style={
        panelStyle ?? {
          position: 'fixed',
          left: 0,
          top: 0,
          width: EMOJI_PICKER_PANEL_WIDTH,
          zIndex: EDITOR_EMOJI_PICKER_Z_INDEX,
          visibility: 'hidden',
          pointerEvents: 'auto',
        }
      }
      className="z-[10040] overflow-y-auto rounded-xl border border-border bg-surface-card p-2 shadow-xl"
    >
      <div className="flex items-center gap-1.5">
        <div className="relative min-w-0 flex-1">
          <Search
            size={13}
            aria-hidden="true"
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            onKeyDown={onSearchKeyDown}
            placeholder="Search emoji"
            aria-label="Search emoji"
            autoComplete="off"
            className="min-h-8 w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <button
          type="button"
          aria-label="Close emoji picker"
          onClick={onClose}
          className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      {!query.trim() ? (
        <fieldset
          aria-label="Emoji categories"
          className="mt-2 flex gap-1 overflow-x-auto border-0 p-0 pb-1"
        >
          {recents.length > 0 ? (
            <button
              type="button"
              aria-pressed={group === 'recents'}
              onClick={() => onSelectGroup('recents')}
              className={cn(
                'shrink-0 rounded-md px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-[0.08em] transition-colors',
                group === 'recents'
                  ? 'bg-primary text-white'
                  : 'text-muted-foreground hover:bg-surface-muted'
              )}
            >
              Recent
            </button>
          ) : null}
          {EMOJI_GROUPS.map((entry) => (
            <button
              key={entry.id}
              type="button"
              aria-pressed={group === entry.id}
              onClick={() => onSelectGroup(entry.id)}
              className={cn(
                'shrink-0 rounded-md px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-[0.08em] transition-colors',
                group === entry.id
                  ? 'bg-primary text-white'
                  : 'text-muted-foreground hover:bg-surface-muted'
              )}
            >
              {entry.label}
            </button>
          ))}
        </fieldset>
      ) : null}

      <div className="mt-1.5 grid max-h-56 grid-cols-8 gap-0.5 overflow-y-auto pr-0.5">
        {entries.map((entry, index) => (
          <button
            key={entry.emoji}
            type="button"
            data-emoji-option
            aria-label={`${entry.name} emoji`}
            title={entry.name}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => onSelectEntry(entry)}
            onKeyDown={(event) => onOptionKeyDown(event, index)}
            className="flex size-8 items-center justify-center rounded-md text-xl leading-none transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {entry.emoji}
          </button>
        ))}
        {entries.length === 0 ? (
          <p className="col-span-8 px-2 py-4 text-center text-xs text-muted-foreground">
            No emoji match that search.
          </p>
        ) : null}
      </div>

      <p className="mt-1 border-t border-border px-1 pt-1.5 font-mono text-[8px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
        Recents stay on this device.
      </p>
    </DismissableLayerBranch>
  );
}
