import type { InlineFormatCommand } from './inline-commands';

/**
 * The inline shortcuts every rich editor accepts.
 *
 * Each surface used to keep its own modifier map: the block editor handled
 * only the link key, the composer and the in-page overlay handled bold, italic,
 * underline and link, and the table cell handled bold, italic and link. A
 * keystroke could therefore format on one surface and do nothing on another.
 * The rule lives here; each surface only decides which commands its toolbar can
 * serialize and what a link shortcut opens.
 */
export type EditorFormatShortcut = Extract<
  InlineFormatCommand,
  'bold' | 'italic' | 'underline' | 'link'
>;

export interface EditorFormatShortcutSpec {
  /** Lowercase `KeyboardEvent.key` that triggers the shortcut. */
  key: string;
  /** Display chord for button titles, for example "⌘B". */
  label: string;
  /** WAI-ARIA `aria-keyshortcuts` value for Cmd and Ctrl. */
  ariaKeyshortcuts: string;
}

function shortcutSpec(key: string, label: string): EditorFormatShortcutSpec {
  const upper = key.toUpperCase();
  return { key, label, ariaKeyshortcuts: `Meta+${upper} Control+${upper}` };
}

/** One source for the resolver keys, toolbar titles and ARIA metadata. */
export const EDITOR_FORMAT_SHORTCUTS: Readonly<
  Record<EditorFormatShortcut, EditorFormatShortcutSpec>
> = {
  bold: shortcutSpec('b', '⌘B'),
  italic: shortcutSpec('i', '⌘I'),
  underline: shortcutSpec('u', '⌘U'),
  link: shortcutSpec('k', '⌘K'),
};

const COMMAND_BY_KEY: ReadonlyMap<string, EditorFormatShortcut> = new Map(
  (
    Object.entries(EDITOR_FORMAT_SHORTCUTS) as [EditorFormatShortcut, EditorFormatShortcutSpec][]
  ).map(([command, spec]) => [spec.key, command] as const)
);

const SHORTCUT_BY_COMMAND: Partial<Record<InlineFormatCommand, EditorFormatShortcutSpec>> = {
  ...EDITOR_FORMAT_SHORTCUTS,
  editLink: EDITOR_FORMAT_SHORTCUTS.link,
};

/** Toolbar metadata for a command that accepts a shared formatting chord. */
export function formatShortcutSpec(command: InlineFormatCommand): EditorFormatShortcutSpec | null {
  return SHORTCUT_BY_COMMAND[command] ?? null;
}

export interface EditorFormatShortcutEvent {
  key: string;
  metaKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
}

/**
 * The formatting command for a keydown event, or null.
 *
 * Alt and Shift are deliberate non-matches: the browser uses those chords for
 * its own commands (for example Ctrl+Shift+B and Ctrl+Shift+I in Chromium), and
 * an editor must not turn them into a formatting action. Composition input is
 * ignored too, so an IME candidate keystroke cannot format the document. Cmd
 * and Ctrl are both accepted so the same physical gesture works on macOS and
 * elsewhere.
 */
export function formatShortcutCommand(
  event: EditorFormatShortcutEvent
): EditorFormatShortcut | null {
  if (event.isComposing) return null;
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return null;
  return COMMAND_BY_KEY.get(event.key.toLowerCase()) ?? null;
}
