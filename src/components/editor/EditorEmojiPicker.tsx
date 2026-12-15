'use client';

import { DismissableLayerBranch } from '@radix-ui/react-dismissable-layer';
import { useFocusScopeBranch } from '@radix-ui/react-focus-scope';
import { Search, Smile, X } from 'lucide-react';
import {
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { useEscapeLayer } from '@/components/ui/useEscapeLayer';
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
import { announceEditorEmojiPickerOpen } from './editor-events';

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
 * The portalled panel sits above every editor host layer: the row studio
 * dialog (`10021`), the composer top bar (`10030`), the composer/row sidebars
 * (`10010`) and the overlay sidebar (`9998`). A picker opened from any of them
 * must stay clickable instead of painting under its host.
 */
export const EDITOR_EMOJI_PICKER_Z_INDEX = 10040;
export const EDITOR_EMOJI_PICKER_SELECTOR = '[data-emoji-picker]';

/** Whether focus or a pointer event is inside the shared picker's panel. */
export function isInsideEditorEmojiPicker(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(EDITOR_EMOJI_PICKER_SELECTOR) !== null;
}

const PANEL_WIDTH = 288;
const PANEL_ESTIMATE = 360;
const VIEWPORT_MARGIN = 8;

function samePanelStyle(a: CSSProperties | null, b: CSSProperties): boolean {
  return Boolean(
    a &&
      a.position === b.position &&
      a.left === b.left &&
      a.top === b.top &&
      a.bottom === b.bottom &&
      a.width === b.width &&
      a.maxHeight === b.maxHeight &&
      a.zIndex === b.zIndex &&
      a.pointerEvents === b.pointerEvents
  );
}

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
  const [panelNode, setPanelNode] = useState<HTMLDivElement | null>(null);
  const [panelStyle, setPanelStyle] = useState<CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const panelId = useId();

  // The trigger lives inside the modal's focus and dismissable layers; the
  // panel is portalled outside their DOM subtrees. Register the panel as a
  // branch of both, or Radix reclaims focus from the search field and treats
  // a click on an emoji as an outside click that closes the whole dialog.
  useFocusScopeBranch(panelNode);

  const setPanelRef = useCallback((node: HTMLDivElement | null) => {
    panelRef.current = node;
    setPanelNode(node);
  }, []);

  // Escape closes the picker, never the surrounding civics/direct-email dialog.
  useEscapeLayer(open, panelRef, () => {
    setOpenState(false);
    triggerRef.current?.focus();
  });

  const updatePosition = useCallback(() => {
    if (!open) return;
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const width = Math.min(PANEL_WIDTH, Math.max(0, viewportWidth - VIEWPORT_MARGIN * 2));
    const left = Math.min(
      Math.max(rect.right - width, VIEWPORT_MARGIN),
      Math.max(VIEWPORT_MARGIN, viewportWidth - width - VIEWPORT_MARGIN)
    );
    const measuredHeight = panelRef.current?.getBoundingClientRect().height ?? 0;
    const panelHeight = measuredHeight > 0 ? measuredHeight : PANEL_ESTIMATE;
    const spaceBelow = viewportHeight - rect.bottom - VIEWPORT_MARGIN;
    const spaceAbove = rect.top - VIEWPORT_MARGIN;
    const openAbove = spaceBelow < panelHeight && spaceAbove > spaceBelow;
    const available = openAbove ? spaceAbove : spaceBelow;
    const maxHeight = Math.max(120, Math.min(viewportHeight - VIEWPORT_MARGIN * 2, available));
    const next: CSSProperties = {
      position: 'fixed',
      left,
      width,
      maxHeight,
      zIndex: EDITOR_EMOJI_PICKER_Z_INDEX,
      // A modal Radix Dialog disables pointer events on `body` outside its
      // layer. The panel is a body child, so it must explicitly re-enable them
      // or every mouse click lands on an inert surface.
      pointerEvents: 'auto',
      ...(openAbove
        ? { bottom: Math.max(VIEWPORT_MARGIN, viewportHeight - rect.top + 4) }
        : { top: Math.max(VIEWPORT_MARGIN, rect.bottom + 4) }),
    };
    setPanelStyle((previous) => (samePanelStyle(previous, next) ? previous : next));
  }, [open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    setRecents(recentEmojiEntries());
  }, [open]);

  // Focus after the branch registries have painted, not in the same commit.
  // Radix publishes the focus-scope branch on a following render; focusing
  // before that makes the scope see the search field as outside and pull focus
  // back to the dialog's last focused element. When that trap wins the race,
  // retry on the next frames until the branch is registered; in environments
  // without a trapped modal the first attempt sticks and no frame is scheduled.
  useEffect(() => {
    if (!open || !panelNode) return;
    let frame = 0;
    let attempts = 0;
    const focusSearch = () => {
      const input = searchRef.current;
      if (!input) return;
      if (panelRef.current?.contains(document.activeElement)) return;
      input.focus();
      if (attempts >= 10 || panelRef.current?.contains(document.activeElement)) return;
      attempts += 1;
      frame = window.requestAnimationFrame(focusSearch);
    };
    const timer = window.setTimeout(focusSearch, 0);
    return () => {
      window.clearTimeout(timer);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [open, panelNode]);

  useLayoutEffect(() => {
    if (!open) {
      setPanelStyle(null);
      return;
    }
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, updatePosition]);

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
  }, [open, setOpenState]);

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
            <DismissableLayerBranch
              ref={setPanelRef}
              id={panelId}
              role="dialog"
              aria-label="Emoji picker"
              data-emoji-picker="true"
              onKeyDown={handlePanelKeyDown}
              style={
                panelStyle ?? {
                  position: 'fixed',
                  left: 0,
                  top: 0,
                  width: PANEL_WIDTH,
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
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      // The panel is portalled, but the picker is opened from a
                      // CRM/civic form. Enter must search, never submit the
                      // surrounding dialog and save or send unfinished copy.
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
                    setOpenState(false);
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
            </DismissableLayerBranch>,
            document.body
          )
        : null}
    </div>
  );
}
