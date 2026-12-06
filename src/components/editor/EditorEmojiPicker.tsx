'use client';

import { Search, Smile, X } from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import {
  EMOJI_GROUPS,
  type EmojiEntry,
  type EmojiGroupId,
  emojiForGroup,
  recentEmojiEntries,
  rememberEmoji,
  searchEmoji,
} from '@/lib/editor/emoji';
import { cn } from '@/lib/utils';

type EditorEmojiPickerProps = {
  onSelect: (emoji: string) => boolean | undefined;
  disabled?: boolean;
  className?: string;
};

/**
 * One searchable, keyboard-accessible emoji picker for every text mode.
 *
 * The trigger prevents its own mouse-down default so the textarea/input keeps
 * its selection while the picker opens. Selecting an emoji calls `onSelect`,
 * and the owning surface restores focus and the caret; the picker itself never
 * owns the document selection.
 */
export function EditorEmojiPicker({
  onSelect,
  disabled = false,
  className,
}: EditorEmojiPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<EmojiGroupId | 'recents'>('smileys');
  const [recents, setRecents] = useState<EmojiEntry[]>([]);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    setRecents(recentEmojiEntries());
    queueMicrotask(() => searchRef.current?.focus());
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Capture on `window`, before Radix's document capture handler. Escape
      // closes the picker, never the surrounding civics/direct-email dialog.
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };

    document.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [open]);

  const entries = query.trim()
    ? searchEmoji(query)
    : group === 'recents'
      ? recents
      : emojiForGroup(group);

  const focusEmoji = (index: number) => {
    const buttons = panelRef.current?.querySelectorAll<HTMLButtonElement>('[data-emoji-option]');
    if (!buttons?.length) return;
    buttons[(index + buttons.length) % buttons.length]?.focus();
  };

  const select = (entry: EmojiEntry) => {
    const accepted = onSelect(entry.emoji);
    if (accepted === false) {
      // The editor refused the insertion (over-limit). Close the panel so the
      // refusal notice beside the editor is visible, but do not record an
      // emoji that was never inserted.
      setOpen(false);
      return;
    }
    rememberEmoji(entry.emoji);
    setRecents(recentEmojiEntries());
    setOpen(false);
  };

  const handlePanelKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Tab') return;
    const focusables = panelRef.current?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled])'
    );
    if (!focusables?.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  };

  const handleOptionKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      focusEmoji(index + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      focusEmoji(index - 1);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      focusEmoji(index + 8);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      focusEmoji(index - 8);
    } else if (event.key === 'Home') {
      event.preventDefault();
      focusEmoji(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      focusEmoji(-1);
    }
  };

  return (
    <div className={cn('relative', className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label="Insert emoji"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpen((current) => !current)}
        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40"
      >
        <Smile size={13} aria-hidden="true" />
        Emoji
      </button>

      {open ? (
        <div
          ref={panelRef}
          id={panelId}
          role="dialog"
          aria-label="Emoji picker"
          onKeyDown={handlePanelKeyDown}
          className="absolute right-0 z-50 mt-1 w-72 rounded-xl border border-border bg-surface-card p-2 shadow-xl"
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
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  // The picker lives inside the CRM/civic forms. Enter in a
                  // search field must search, never submit the surrounding
                  // dialog and save or send what the author was still editing.
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                  }
                  if (event.key !== 'ArrowDown') return;
                  event.preventDefault();
                  focusEmoji(0);
                }}
                placeholder="Search emoji"
                aria-label="Search emoji"
                autoComplete="off"
                className="min-h-8 w-full rounded-lg border border-border bg-background py-1.5 pl-8 pr-2 text-xs text-foreground outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/30"
              />
            </div>
            <button
              type="button"
              aria-label="Close emoji picker"
              onClick={() => {
                setOpen(false);
                triggerRef.current?.focus();
              }}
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
                  onClick={() => setGroup('recents')}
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
                  onClick={() => setGroup(entry.id)}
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
                onClick={() => select(entry)}
                onKeyDown={(event) => handleOptionKeyDown(event, index)}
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
        </div>
      ) : null}
    </div>
  );
}
