// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  EDITOR_FORMAT_SHORTCUTS,
  type EditorFormatShortcut,
  formatShortcutCommand,
  formatShortcutSpec,
} from '@/components/editor/inline-shortcuts';

describe('formatShortcutCommand', () => {
  it.each([
    ['b', 'bold'],
    ['i', 'italic'],
    ['u', 'underline'],
    ['k', 'link'],
  ] as const)('maps %s to %s with either command modifier', (key, command) => {
    expect(formatShortcutCommand({ key, ctrlKey: true })).toBe(command);
    expect(formatShortcutCommand({ key, metaKey: true })).toBe(command);
    expect(formatShortcutCommand({ key: key.toUpperCase(), ctrlKey: true })).toBe(command);
  });

  it('ignores chords that belong to the browser, the operating system or an IME', () => {
    expect(formatShortcutCommand({ key: 'b', shiftKey: true, ctrlKey: true })).toBeNull();
    expect(formatShortcutCommand({ key: 'i', altKey: true, metaKey: true })).toBeNull();
    expect(formatShortcutCommand({ key: 'u', ctrlKey: true, altKey: true })).toBeNull();
    expect(formatShortcutCommand({ key: 'b', ctrlKey: true, isComposing: true })).toBeNull();
  });

  it('keeps button titles, aria-keyshortcuts and the resolver in one table', () => {
    for (const command of Object.keys(EDITOR_FORMAT_SHORTCUTS) as EditorFormatShortcut[]) {
      const spec = EDITOR_FORMAT_SHORTCUTS[command];
      const key = spec.key.toUpperCase();
      expect(spec.ariaKeyshortcuts).toBe(`Meta+${key} Control+${key}`);
      expect(formatShortcutCommand({ key: spec.key, ctrlKey: true })).toBe(command);
      expect(formatShortcutSpec(command)).toBe(spec);
    }
    expect(formatShortcutSpec('editLink')).toBe(EDITOR_FORMAT_SHORTCUTS.link);
    expect(formatShortcutSpec('strikethrough')).toBeNull();
  });

  it('ignores keys without a command modifier or outside the vocabulary', () => {
    expect(formatShortcutCommand({ key: 'b' })).toBeNull();
    expect(formatShortcutCommand({ key: 'x', ctrlKey: true })).toBeNull();
    expect(formatShortcutCommand({ key: 'z', ctrlKey: true })).toBeNull();
  });
});
