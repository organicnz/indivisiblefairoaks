'use client';

import {
  Bold,
  Code,
  Eraser,
  Highlighter,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Redo2,
  Strikethrough,
  Underline,
  Undo2,
  Unlink,
} from 'lucide-react';
import {
  type ComponentType,
  Fragment,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { EditorEmojiPicker } from './EditorEmojiPicker';
import { useEditorHistoryControls } from './EditorHistory';
import type { InlineFormatCommand } from './inline-commands';
import { formatShortcutSpec } from './inline-shortcuts';
import { RovingToolbar } from './RovingToolbar';

type ToolbarIcon = ComponentType<{ size?: number; className?: string }>;
type ToolbarVariant = 'pill' | 'panel' | 'block';

interface CommandSpec {
  label: string;
  /** Shown in the button's `title`, e.g. "Bold (⌘B)". */
  title: string;
  /** Accessible name while the selection already carries this format. */
  activeLabel?: string;
  /** Tooltip while the selection already carries this format. */
  activeTitle?: string;
  /** Icon for the button; commands that render a word or glyph omit it. */
  icon?: ToolbarIcon;
  /** Literal text for commands whose control is a word (H2, H3, ¶). */
  glyph?: string;
  /** Which visual run the command belongs to; a separator is drawn between runs. */
  group: 'text' | 'list' | 'link' | 'block';
}

const COMMANDS: Record<InlineFormatCommand, CommandSpec> = {
  bold: {
    label: 'Bold',
    title: 'Bold',
    icon: Bold,
    group: 'text',
  },
  italic: {
    label: 'Italic',
    title: 'Italic',
    icon: Italic,
    group: 'text',
  },
  underline: {
    label: 'Underline',
    title: 'Underline',
    icon: Underline,
    group: 'text',
  },
  strikethrough: {
    label: 'Strikethrough',
    title: 'Strikethrough',
    icon: Strikethrough,
    group: 'text',
  },
  code: { label: 'Inline Code', title: 'Inline code snippet', icon: Code, group: 'text' },
  highlight: { label: 'Highlight', title: 'Highlight selection', icon: Highlighter, group: 'text' },
  bulletList: { label: 'Bullet list', title: 'Bullet list', icon: List, group: 'list' },
  orderedList: { label: 'Numbered list', title: 'Numbered list', icon: ListOrdered, group: 'list' },
  link: {
    label: 'Insert link',
    title: 'Insert link',
    activeLabel: 'Edit link',
    activeTitle: 'Edit link',
    icon: LinkIcon,
    group: 'link',
  },
  unlink: { label: 'Remove link', title: 'Remove link', icon: Unlink, group: 'link' },
  clear: { label: 'Clear formatting', title: 'Clear formatting', icon: Eraser, group: 'link' },
  editLink: {
    label: 'Edit link',
    title: 'Edit link',
    icon: LinkIcon,
    group: 'link',
  },
  h2: { label: 'Heading 2', title: 'Format as Heading 2', glyph: 'H2', group: 'block' },
  h3: { label: 'Heading 3', title: 'Format as Heading 3', glyph: 'H3', group: 'block' },
  paragraph: { label: 'Paragraph', title: 'Format as Paragraph', glyph: '¶', group: 'block' },
};

const VARIANT_STYLES = {
  /** Dark chrome, floating over the page. */
  pill: {
    icon: 13,
    emojiButton:
      'cursor-pointer rounded p-1 text-slate-300 transition-colors hover:bg-white/15 hover:text-white',
    button:
      'rounded p-1 text-slate-300 hover:bg-white/15 hover:text-white transition-colors cursor-pointer',
    glyphButton:
      'rounded px-1.5 py-0.5 text-slate-300 font-bold hover:bg-white/15 hover:text-white transition-colors cursor-pointer text-[10px]',
    activeButton:
      'rounded p-1 bg-accent-gold/20 text-accent-gold ring-1 ring-inset ring-accent-gold/40 hover:bg-accent-gold/25 hover:text-accent-gold',
    activeGlyphButton:
      'rounded px-1.5 py-0.5 bg-accent-gold/20 font-bold text-accent-gold ring-1 ring-inset ring-accent-gold/40 text-[10px]',
    separator: 'mx-0.5 h-3.5 w-px bg-white/20',
  },
  /** Light chrome, inside a modal's form. */
  panel: {
    icon: 14,
    emojiButton: 'rounded p-1.5 text-foreground transition-colors hover:bg-border',
    button: 'p-1.5 rounded hover:bg-border text-foreground transition-colors',
    glyphButton:
      'px-1.5 py-1 rounded hover:bg-border text-foreground font-bold text-[11px] transition-colors',
    activeButton: 'p-1.5 rounded bg-accent-gold/15 text-accent-gold transition-colors',
    activeGlyphButton:
      'px-1.5 py-1 rounded bg-accent-gold/15 text-accent-gold font-bold text-[11px] transition-colors',
    separator: 'mx-1 h-5 w-px bg-border',
  },
  /** Light chrome, inside the admin block editor. */
  block: {
    icon: 14,
    emojiButton:
      'rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-surface-card hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary',
    button:
      'rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-surface-card hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary',
    glyphButton:
      'rounded-md px-2 py-1.5 font-bold text-muted-foreground transition-colors hover:bg-surface-card hover:text-primary dark:hover:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary',
    activeButton:
      'rounded-md p-1.5 bg-surface-card text-primary dark:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary',
    activeGlyphButton:
      'rounded-md px-2 py-1.5 bg-surface-card font-bold text-primary dark:text-primary-on-dark focus-visible:ring-2 focus-visible:ring-primary',
    separator: 'mx-0.5 h-4 w-px bg-border',
  },
} as const;

/** Commands that expose a state rather than being one-shot actions. */
const TOGGLE_COMMANDS = new Set<InlineFormatCommand>([
  'bold',
  'italic',
  'underline',
  'strikethrough',
  'code',
  'highlight',
  'bulletList',
  'orderedList',
  'link',
  'editLink',
]);

export interface EditorInlineToolbarProps {
  variant: ToolbarVariant;
  commands: readonly InlineFormatCommand[];
  /** Commands the current selection already carries, rendered as pressed. */
  activeCommands?: readonly InlineFormatCommand[];
  onCommand: (command: InlineFormatCommand) => void;
  /**
   * Insert an emoji at this surface's preserved selection. When provided, the
   * toolbar mounts the one shared picker; the callback owns insertion and focus.
   */
  onInsertEmoji?: (emoji: string) => boolean;
  /** Notified when the emoji picker opens/closes, so a surface can capture its target. */
  onEmojiOpenChange?: (open: boolean) => void;
  /** Rendered after the last command (counters, hints, status). */
  trailing?: ReactNode;
  className?: string;
  /** Toolbar accessible name. */
  label?: string;
  /** Per-command override, for the block surface's Ctrl-key labels. */
  titleFor?: (command: InlineFormatCommand, defaultTitle: string) => string;
  /** Per-command override, for the block surface's typographic marks. */
  icons?: Partial<Record<InlineFormatCommand, ToolbarIcon>>;
}

/**
 * The one rich formatting toolbar for the block editor, the composer and the
 * in-page overlay.
 *
 * The three surfaces used to keep their own button sets: the admin block
 * toolbar had three hand-written controls with custom SVGs, and the visual
 * toolbar had the full command vocabulary. They had already drifted — the
 * admin toolbar silently had no keyboard activation, and a command could be
 * added to one surface and not the other. This component owns the command
 * metadata, grouping, active state, roving focus and the three visual
 * variants; each surface supplies only the commands that its editor can
 * serialize and its own link control.
 *
 * The admin block toolbar passes `variant="block"` and overrides the titles
 * with its existing Ctrl-key wording. The composer and overlay pass
 * `variant="pill"` and keep their selection-aware link command.
 */
export function EditorInlineToolbar({
  variant,
  commands,
  activeCommands,
  onCommand,
  onInsertEmoji,
  onEmojiOpenChange,
  trailing,
  className,
  label = 'Text formatting',
  titleFor,
  icons,
}: EditorInlineToolbarProps) {
  const styles = VARIANT_STYLES[variant];
  const history = useEditorHistoryControls();
  const historyActivation = (run: () => void) =>
    variant === 'panel'
      ? { onClick: run }
      : {
          onMouseDown: (event: ReactMouseEvent) => {
            event.preventDefault();
            run();
          },
          onKeyDown: (event: ReactKeyboardEvent) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault();
              run();
            }
          },
        };
  const historyButtonClass = `${styles.button} disabled:cursor-not-allowed disabled:opacity-40`;
  return (
    <RovingToolbar label={label} className={className ?? 'flex flex-wrap items-center gap-1'}>
      {history ? (
        <>
          <button
            type="button"
            {...historyActivation(() => history.undo())}
            disabled={!history.canUndo}
            className={historyButtonClass}
            title="Undo (⌘Z)"
            aria-label="Undo"
            aria-keyshortcuts="Meta+Z Control+Z"
          >
            <Undo2 size={styles.icon} aria-hidden="true" />
          </button>
          <button
            type="button"
            {...historyActivation(() => history.redo())}
            disabled={!history.canRedo}
            className={historyButtonClass}
            title="Redo (⌘⇧Z)"
            aria-label="Redo"
            aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z"
          >
            <Redo2 size={styles.icon} aria-hidden="true" />
          </button>
          {commands.length > 0 ? <span className={styles.separator} aria-hidden="true" /> : null}
        </>
      ) : null}
      {commands.map((command, index) => {
        const spec = COMMANDS[command];
        const previous = index > 0 ? COMMANDS[commands[index - 1]] : null;
        const Icon = icons?.[command] ?? spec.icon;
        const isActive = activeCommands?.includes(command) ?? false;
        const actionLabel = isActive ? (spec.activeLabel ?? spec.label) : spec.label;
        const shortcut = formatShortcutSpec(command);
        const baseTitle = isActive ? (spec.activeTitle ?? spec.title) : spec.title;
        const defaultTitle = shortcut ? `${baseTitle} (${shortcut.label})` : baseTitle;
        const title = titleFor ? titleFor(command, defaultTitle) : defaultTitle;
        /*
         * The pill and block variants live over a contentEditable (or a
         * block's contentEditable region), so mouse-down must be cancelled or
         * the selection collapses before the command runs. The panel variant
         * targets a textarea by id and keeps the ordinary click.
         */
        const handleCommand = () => onCommand(command);
        const activation =
          variant === 'panel'
            ? { onClick: handleCommand }
            : {
                onMouseDown: (event: ReactMouseEvent) => {
                  event.preventDefault();
                  handleCommand();
                },
                onKeyDown: (event: ReactKeyboardEvent) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    handleCommand();
                  }
                },
              };

        return (
          <Fragment key={command}>
            {previous && previous.group !== spec.group && (
              <span className={styles.separator} aria-hidden="true" />
            )}
            <button
              type="button"
              {...activation}
              className={
                isActive
                  ? Icon
                    ? styles.activeButton
                    : styles.activeGlyphButton
                  : Icon
                    ? styles.button
                    : styles.glyphButton
              }
              title={title}
              aria-label={actionLabel}
              aria-pressed={TOGGLE_COMMANDS.has(command) ? isActive : undefined}
              aria-keyshortcuts={shortcut?.ariaKeyshortcuts}
            >
              {Icon ? <Icon size={styles.icon} /> : spec.glyph}
            </button>
          </Fragment>
        );
      })}
      {onInsertEmoji ? (
        <EditorEmojiPicker
          onSelect={onInsertEmoji}
          onOpenChange={onEmojiOpenChange}
          compact
          iconSize={styles.icon}
          triggerClassName={styles.emojiButton}
          className="inline-flex"
        />
      ) : null}
      {trailing}
    </RovingToolbar>
  );
}
