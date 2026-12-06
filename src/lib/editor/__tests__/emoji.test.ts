// @vitest-environment jsdom-same-realm
import { beforeEach, describe, expect, it } from 'vitest';
import {
  EMOJI,
  EMOJI_GROUPS,
  EMOJI_RECENTS_KEY,
  emojiForGroup,
  readRecentEmoji,
  recentEmojiEntries,
  rememberEmoji,
  searchEmoji,
} from '@/lib/editor/emoji';

describe('editor emoji catalogue', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('has one valid, non-empty group for every catalogue entry', () => {
    const groupIds = new Set(EMOJI_GROUPS.map((group) => group.id));
    expect(EMOJI.length).toBeGreaterThan(100);
    expect(new Set(EMOJI.map((entry) => entry.emoji)).size).toBe(EMOJI.length);

    for (const entry of EMOJI) {
      expect(groupIds.has(entry.group)).toBe(true);
      expect(entry.name.trim()).not.toBe('');
      expect(emojiForGroup(entry.group)).toContain(entry);
    }
  });

  it('searches names and keywords case-insensitively', () => {
    expect(searchEmoji('TACO').map((entry) => entry.emoji)).toContain('🌮');
    expect(searchEmoji('heart').length).toBeGreaterThan(5);
    expect(searchEmoji('not-a-real-emoji')).toEqual([]);
  });

  it('reads and writes a bounded, de-duplicated recent list', () => {
    expect(readRecentEmoji()).toEqual([]);
    rememberEmoji('🙂');
    rememberEmoji('🌮');
    expect(readRecentEmoji()).toEqual(['🌮', '🙂']);

    rememberEmoji('🙂');
    expect(readRecentEmoji()).toEqual(['🙂', '🌮']);

    for (const entry of EMOJI.slice(0, 12)) rememberEmoji(entry.emoji);
    expect(readRecentEmoji().length).toBeLessThanOrEqual(8);
    expect(recentEmojiEntries().length).toBe(readRecentEmoji().length);
  });

  it('ignores corrupt or non-array recents instead of breaking the editor', () => {
    localStorage.setItem(EMOJI_RECENTS_KEY, '{not-json');
    expect(readRecentEmoji()).toEqual([]);
    localStorage.setItem(EMOJI_RECENTS_KEY, JSON.stringify({ emoji: '🙂' }));
    expect(readRecentEmoji()).toEqual([]);
    localStorage.setItem(EMOJI_RECENTS_KEY, JSON.stringify(['🙂', 42, '']));
    expect(readRecentEmoji()).toEqual(['🙂']);
  });
});
