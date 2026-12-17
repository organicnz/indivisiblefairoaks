'use client';

import { Smile } from 'lucide-react';
import {
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useEscapeLayer } from '@/components/ui/useEscapeLayer';
import {
  type EmojiEntry,
  type EmojiGroupId,
  emojiForGroup,
  recentEmojiEntries,
  rememberEmoji,
  searchEmoji,
} from '@/lib/editor/emoji';
import { cn } from '@/lib/utils';
import { EmojiPickerPanel } from './EmojiPickerPanel';
import { announceEditorEmojiPickerOpen } from './editor-events';
import { useEmojiPickerPanel } from './useEmojiPickerPanel';

export {
  EDITOR_EMOJI_PICKER_SELECTOR,
  EDITOR_EMOJI_PICKER_Z_INDEX,
  isInsideEditorEmojiPicker,
} from './emoji-picker-panel';

type EditorEmojiPickerProps = {
  onSelect: (emoji: string) => boolean | undefined;
  disabled?: boolean;
  className?: string;
  /** Icon-only trigger, for a rich-formatting toolbar. */
  compact?: boolean;
  /** Trigger styling override so the picker matches its toolbar variant. */
  triggerClassName?: string;
  /** Icon size override for a compact toolbar. */
  iconSize?: number;
  /**
   * Notified when the panel opens or closes. A rich-text surface captures its
   * active editor while the panel opens, before the search field takes focus.
   */
  onOpenChange?: (open: boolean) => void;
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
  compact = false,
  triggerClassName,
  iconSize = 13,
  onOpenChange,
}: EditorEmojiPickerProps) {
  const [open, setOpen] = useState(false);
  const openRef = useRef(false);
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const setOpenState = useCallback((next: boolean) => {
    if (next && !openRef.current) announceEditorEmojiPickerOpen();
    openRef.current = next;
    setOpen(next);
    onOpenChangeRef.current?.(next);
  }, []);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<EmojiGroupId | 'recents'>('smileys');
  const [recents, setRecents] = useState<EmojiEntry[]>([]);
  const panelId = useId();
  const { triggerRef, panelRef, searchRef, setPanelRef, panelStyle } = useEmojiPickerPanel(open);

  // Escape closes the picker, never the surrounding civics/direct-email dialog.
  useEscapeLayer(open, panelRef, () => {
    setOpenState(false);
    triggerRef.current?.focus();
  });

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    setRecents(recentEmojiEntries());
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      setOpenState(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open, setOpenState, panelRef, triggerRef]);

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
      setOpenState(false);
      return;
    }
    rememberEmoji(entry.emoji);
    setRecents(recentEmojiEntries());
    setOpenState(false);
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

  const handleSearchKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    // The panel is portalled, but the picker is opened from a CRM/civic form.
    // Enter must search, never submit the surrounding dialog and save or send
    // unfinished copy.
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (event.key !== 'ArrowDown') return;
    event.preventDefault();
    focusEmoji(0);
  };

  return (
    <div className={cn('relative', className)}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label="Insert emoji"
        title="Insert emoji"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setOpenState(!open)}
        className={
          triggerClassName ??
          'inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-border bg-surface-card px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-muted-foreground transition-colors hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40'
        }
      >
        <Smile size={iconSize} aria-hidden="true" />
        {compact ? null : 'Emoji'}
      </button>

      {open && typeof document !== 'undefined'
        ? createPortal(
            <EmojiPickerPanel
              panelId={panelId}
              setPanelRef={setPanelRef}
              panelStyle={panelStyle}
              searchRef={searchRef}
              query={query}
              onQueryChange={setQuery}
              group={group}
              onSelectGroup={setGroup}
              recents={recents}
              entries={entries}
              onSearchKeyDown={handleSearchKeyDown}
              onPanelKeyDown={handlePanelKeyDown}
              onOptionKeyDown={handleOptionKeyDown}
              onSelectEntry={select}
              onClose={() => {
                setOpenState(false);
                triggerRef.current?.focus();
              }}
            />,
            document.body
          )
        : null}
    </div>
  );
}
