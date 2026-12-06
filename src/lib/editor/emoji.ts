/**
 * The one emoji catalogue for the editorial surfaces.
 *
 * This is deliberately a small, local, curated set rather than a dependency or
 * a generated Unicode table. The glyphs are rendered by the reader's emoji
 * font; the names and keywords are ours, so there is no third-party dataset to
 * license, pin, or update. Skin-tone variants and shortcodes are a product
 * decision (issue #210 / #193) and are intentionally not offered yet.
 *
 * The module is pure so the same search, recents, and grapheme rules can be
 * tested on the server and in the browser.
 */

export type EmojiGroupId =
  | 'smileys'
  | 'gestures'
  | 'hearts'
  | 'nature'
  | 'food'
  | 'activities'
  | 'travel'
  | 'objects'
  | 'symbols';

export type EmojiEntry = {
  emoji: string;
  name: string;
  keywords: readonly string[];
  group: EmojiGroupId;
};

export const EMOJI_GROUPS = [
  { id: 'smileys', label: 'Smileys' },
  { id: 'gestures', label: 'Gestures' },
  { id: 'hearts', label: 'Hearts' },
  { id: 'nature', label: 'Nature' },
  { id: 'food', label: 'Food' },
  { id: 'activities', label: 'Activities' },
  { id: 'travel', label: 'Travel' },
  { id: 'objects', label: 'Objects' },
  { id: 'symbols', label: 'Symbols' },
] as const satisfies readonly { id: EmojiGroupId; label: string }[];

export const EMOJI = [
  { emoji: '😀', name: 'grinning face', keywords: ['smile', 'happy'], group: 'smileys' },
  {
    emoji: '😃',
    name: 'grinning face with big eyes',
    keywords: ['smile', 'happy'],
    group: 'smileys',
  },
  {
    emoji: '😄',
    name: 'grinning face with smiling eyes',
    keywords: ['smile', 'happy'],
    group: 'smileys',
  },
  { emoji: '😁', name: 'beaming face', keywords: ['grin', 'happy'], group: 'smileys' },
  { emoji: '😆', name: 'grinning squinting face', keywords: ['laugh', 'happy'], group: 'smileys' },
  {
    emoji: '😅',
    name: 'grinning face with sweat',
    keywords: ['relief', 'laugh'],
    group: 'smileys',
  },
  {
    emoji: '😂',
    name: 'face with tears of joy',
    keywords: ['laugh', 'cry', 'funny'],
    group: 'smileys',
  },
  {
    emoji: '🤣',
    name: 'rolling on the floor laughing',
    keywords: ['laugh', 'funny'],
    group: 'smileys',
  },
  {
    emoji: '😊',
    name: 'smiling face with smiling eyes',
    keywords: ['warm', 'happy'],
    group: 'smileys',
  },
  { emoji: '😇', name: 'smiling face with halo', keywords: ['angel', 'kind'], group: 'smileys' },
  { emoji: '🙂', name: 'slightly smiling face', keywords: ['smile', 'ok'], group: 'smileys' },
  { emoji: '😉', name: 'winking face', keywords: ['wink', 'friendly'], group: 'smileys' },
  {
    emoji: '😍',
    name: 'smiling face with heart eyes',
    keywords: ['love', 'heart'],
    group: 'smileys',
  },
  { emoji: '🤩', name: 'star struck face', keywords: ['amazed', 'excited'], group: 'smileys' },
  { emoji: '😘', name: 'face blowing a kiss', keywords: ['kiss', 'love'], group: 'smileys' },
  {
    emoji: '😎',
    name: 'smiling face with sunglasses',
    keywords: ['cool', 'confident'],
    group: 'smileys',
  },
  { emoji: '🤓', name: 'nerd face', keywords: ['smart', 'glasses'], group: 'smileys' },
  { emoji: '🤔', name: 'thinking face', keywords: ['question', 'idea'], group: 'smileys' },
  { emoji: '🧐', name: 'face with monocle', keywords: ['inspect', 'curious'], group: 'smileys' },
  { emoji: '😴', name: 'sleeping face', keywords: ['tired', 'rest'], group: 'smileys' },
  { emoji: '😢', name: 'crying face', keywords: ['sad', 'tear'], group: 'smileys' },
  { emoji: '😭', name: 'loudly crying face', keywords: ['sad', 'tears'], group: 'smileys' },
  { emoji: '😡', name: 'pouting face', keywords: ['angry', 'mad'], group: 'smileys' },
  { emoji: '🤯', name: 'exploding head', keywords: ['mind blown', 'shock'], group: 'smileys' },
  { emoji: '🥳', name: 'partying face', keywords: ['celebrate', 'party'], group: 'smileys' },
  { emoji: '🤗', name: 'hugging face', keywords: ['hug', 'welcome'], group: 'smileys' },
  {
    emoji: '🤭',
    name: 'face with hand over mouth',
    keywords: ['oops', 'giggle'],
    group: 'smileys',
  },
  { emoji: '🫡', name: 'saluting face', keywords: ['yes', 'respect'], group: 'smileys' },
  { emoji: '🫠', name: 'melting face', keywords: ['hot', 'overwhelmed'], group: 'smileys' },

  { emoji: '👋', name: 'waving hand', keywords: ['hello', 'bye'], group: 'gestures' },
  { emoji: '🤚', name: 'raised back of hand', keywords: ['stop', 'hand'], group: 'gestures' },
  { emoji: '✋', name: 'raised hand', keywords: ['stop', 'high five'], group: 'gestures' },
  { emoji: '🖖', name: 'vulcan salute', keywords: ['spock', 'live long'], group: 'gestures' },
  { emoji: '👌', name: 'ok hand', keywords: ['ok', 'perfect'], group: 'gestures' },
  { emoji: '🤌', name: 'pinched fingers', keywords: ['italian', 'why'], group: 'gestures' },
  { emoji: '✌️', name: 'victory hand', keywords: ['peace', 'two'], group: 'gestures' },
  { emoji: '🤞', name: 'crossed fingers', keywords: ['luck', 'hope'], group: 'gestures' },
  { emoji: '🤟', name: 'love you gesture', keywords: ['love', 'sign'], group: 'gestures' },
  { emoji: '🤘', name: 'sign of the horns', keywords: ['rock', 'music'], group: 'gestures' },
  {
    emoji: '👈',
    name: 'backhand index pointing left',
    keywords: ['point', 'left'],
    group: 'gestures',
  },
  {
    emoji: '👉',
    name: 'backhand index pointing right',
    keywords: ['point', 'right'],
    group: 'gestures',
  },
  { emoji: '👆', name: 'backhand index pointing up', keywords: ['point', 'up'], group: 'gestures' },
  {
    emoji: '👇',
    name: 'backhand index pointing down',
    keywords: ['point', 'down'],
    group: 'gestures',
  },
  { emoji: '👍', name: 'thumbs up', keywords: ['yes', 'approve'], group: 'gestures' },
  { emoji: '👎', name: 'thumbs down', keywords: ['no', 'disapprove'], group: 'gestures' },
  { emoji: '✊', name: 'raised fist', keywords: ['power', 'solidarity'], group: 'gestures' },
  { emoji: '👊', name: 'oncoming fist', keywords: ['fist bump', 'power'], group: 'gestures' },
  { emoji: '🤛', name: 'left facing fist', keywords: ['fist bump'], group: 'gestures' },
  { emoji: '🤜', name: 'right facing fist', keywords: ['fist bump'], group: 'gestures' },
  { emoji: '👏', name: 'clapping hands', keywords: ['applause', 'bravo'], group: 'gestures' },
  { emoji: '🙌', name: 'raising hands', keywords: ['celebrate', 'praise'], group: 'gestures' },
  { emoji: '🫶', name: 'heart hands', keywords: ['love', 'support'], group: 'gestures' },
  { emoji: '🤝', name: 'handshake', keywords: ['agreement', 'partner'], group: 'gestures' },
  { emoji: '🙏', name: 'folded hands', keywords: ['thanks', 'please'], group: 'gestures' },
  { emoji: '💪', name: 'flexed biceps', keywords: ['strong', 'organize'], group: 'gestures' },

  { emoji: '❤️', name: 'red heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '🧡', name: 'orange heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '💛', name: 'yellow heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '💚', name: 'green heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '💙', name: 'blue heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '💜', name: 'purple heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '🖤', name: 'black heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '🤍', name: 'white heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '🤎', name: 'brown heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '💔', name: 'broken heart', keywords: ['sad', 'heart'], group: 'hearts' },
  { emoji: '❣️', name: 'heart exclamation', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '💕', name: 'two hearts', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '💞', name: 'revolving hearts', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '💓', name: 'beating heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '💗', name: 'growing heart', keywords: ['love', 'heart'], group: 'hearts' },
  { emoji: '💖', name: 'sparkling heart', keywords: ['love', 'heart'], group: 'hearts' },

  { emoji: '🌱', name: 'seedling', keywords: ['growth', 'organize'], group: 'nature' },
  { emoji: '🌿', name: 'herb', keywords: ['green', 'plant'], group: 'nature' },
  { emoji: '🍀', name: 'four leaf clover', keywords: ['luck', 'green'], group: 'nature' },
  { emoji: '🌻', name: 'sunflower', keywords: ['flower', 'hope'], group: 'nature' },
  { emoji: '🌈', name: 'rainbow', keywords: ['pride', 'hope'], group: 'nature' },
  { emoji: '☀️', name: 'sun', keywords: ['sunny', 'day'], group: 'nature' },
  { emoji: '🌤️', name: 'sun behind small cloud', keywords: ['weather', 'day'], group: 'nature' },
  { emoji: '🌧️', name: 'cloud with rain', keywords: ['weather', 'rain'], group: 'nature' },
  { emoji: '❄️', name: 'snowflake', keywords: ['winter', 'cold'], group: 'nature' },
  { emoji: '🔥', name: 'fire', keywords: ['hot', 'urgent'], group: 'nature' },
  { emoji: '🌊', name: 'water wave', keywords: ['ocean', 'wave'], group: 'nature' },
  { emoji: '🌎', name: 'globe americas', keywords: ['world', 'earth'], group: 'nature' },
  { emoji: '🌍', name: 'globe europe africa', keywords: ['world', 'earth'], group: 'nature' },
  { emoji: '🌏', name: 'globe asia australia', keywords: ['world', 'earth'], group: 'nature' },
  { emoji: '🕊️', name: 'dove', keywords: ['peace', 'bird'], group: 'nature' },
  { emoji: '🐝', name: 'honeybee', keywords: ['bee', 'pollinate'], group: 'nature' },
  { emoji: '🦋', name: 'butterfly', keywords: ['change', 'nature'], group: 'nature' },
  { emoji: '🌲', name: 'evergreen tree', keywords: ['tree', 'forest'], group: 'nature' },
  { emoji: '🌳', name: 'deciduous tree', keywords: ['tree', 'forest'], group: 'nature' },
  { emoji: '🌸', name: 'cherry blossom', keywords: ['flower', 'spring'], group: 'nature' },

  { emoji: '🍎', name: 'red apple', keywords: ['fruit', 'food'], group: 'food' },
  { emoji: '🍊', name: 'tangerine', keywords: ['fruit', 'food'], group: 'food' },
  { emoji: '🍋', name: 'lemon', keywords: ['fruit', 'food'], group: 'food' },
  { emoji: '🍉', name: 'watermelon', keywords: ['fruit', 'summer'], group: 'food' },
  { emoji: '🍇', name: 'grapes', keywords: ['fruit', 'food'], group: 'food' },
  { emoji: '🍓', name: 'strawberry', keywords: ['fruit', 'food'], group: 'food' },
  { emoji: '🥑', name: 'avocado', keywords: ['food', 'healthy'], group: 'food' },
  { emoji: '🥕', name: 'carrot', keywords: ['food', 'healthy'], group: 'food' },
  { emoji: '🍞', name: 'bread', keywords: ['food', 'bake'], group: 'food' },
  { emoji: '🍕', name: 'pizza', keywords: ['food', 'party'], group: 'food' },
  { emoji: '🌮', name: 'taco', keywords: ['food', 'party'], group: 'food' },
  { emoji: '🍩', name: 'doughnut', keywords: ['food', 'treat'], group: 'food' },
  { emoji: '☕', name: 'hot beverage', keywords: ['coffee', 'tea'], group: 'food' },
  { emoji: '🍵', name: 'teacup', keywords: ['tea', 'warm'], group: 'food' },
  { emoji: '🥤', name: 'cup with straw', keywords: ['drink', 'soda'], group: 'food' },
  { emoji: '🍪', name: 'cookie', keywords: ['food', 'treat'], group: 'food' },

  { emoji: '🎉', name: 'party popper', keywords: ['celebrate', 'party'], group: 'activities' },
  { emoji: '🎊', name: 'confetti ball', keywords: ['celebrate', 'party'], group: 'activities' },
  { emoji: '🎈', name: 'balloon', keywords: ['party', 'celebrate'], group: 'activities' },
  { emoji: '🎁', name: 'wrapped gift', keywords: ['gift', 'surprise'], group: 'activities' },
  { emoji: '🏆', name: 'trophy', keywords: ['win', 'award'], group: 'activities' },
  { emoji: '🥇', name: 'first place medal', keywords: ['win', 'award'], group: 'activities' },
  { emoji: '⚽', name: 'soccer ball', keywords: ['sport', 'game'], group: 'activities' },
  { emoji: '🏀', name: 'basketball', keywords: ['sport', 'game'], group: 'activities' },
  { emoji: '🏃', name: 'person running', keywords: ['run', 'action'], group: 'activities' },
  { emoji: '🚶', name: 'person walking', keywords: ['walk', 'action'], group: 'activities' },
  { emoji: '🚴', name: 'person biking', keywords: ['bike', 'action'], group: 'activities' },
  {
    emoji: '🧘',
    name: 'person in lotus position',
    keywords: ['yoga', 'calm'],
    group: 'activities',
  },
  { emoji: '🎸', name: 'guitar', keywords: ['music', 'play'], group: 'activities' },
  { emoji: '🎤', name: 'microphone', keywords: ['speak', 'music'], group: 'activities' },
  { emoji: '🎬', name: 'clapper board', keywords: ['film', 'action'], group: 'activities' },
  { emoji: '🎨', name: 'artist palette', keywords: ['art', 'create'], group: 'activities' },
  { emoji: '📸', name: 'camera with flash', keywords: ['photo', 'capture'], group: 'activities' },
  { emoji: '🎯', name: 'direct hit', keywords: ['target', 'goal'], group: 'activities' },
  { emoji: '🧩', name: 'puzzle piece', keywords: ['puzzle', 'solve'], group: 'activities' },
  { emoji: '🎲', name: 'game die', keywords: ['game', 'chance'], group: 'activities' },

  { emoji: '🚗', name: 'automobile', keywords: ['car', 'drive'], group: 'travel' },
  { emoji: '🚌', name: 'bus', keywords: ['transit', 'travel'], group: 'travel' },
  { emoji: '🚲', name: 'bicycle', keywords: ['bike', 'transit'], group: 'travel' },
  { emoji: '🚆', name: 'train', keywords: ['transit', 'travel'], group: 'travel' },
  { emoji: '✈️', name: 'airplane', keywords: ['travel', 'flight'], group: 'travel' },
  { emoji: '🚀', name: 'rocket', keywords: ['launch', 'fast'], group: 'travel' },
  { emoji: '🗽', name: 'statue of liberty', keywords: ['freedom', 'civic'], group: 'travel' },
  { emoji: '🏛️', name: 'classical building', keywords: ['civic', 'government'], group: 'travel' },
  { emoji: '🏙️', name: 'cityscape', keywords: ['city', 'community'], group: 'travel' },
  { emoji: '🗺️', name: 'world map', keywords: ['map', 'travel'], group: 'travel' },
  { emoji: '📍', name: 'round pushpin', keywords: ['location', 'place'], group: 'travel' },
  { emoji: '🏠', name: 'house', keywords: ['home', 'community'], group: 'travel' },
  { emoji: '🏥', name: 'hospital', keywords: ['health', 'care'], group: 'travel' },
  { emoji: '🏫', name: 'school', keywords: ['education', 'community'], group: 'travel' },
  { emoji: '⛪', name: 'church', keywords: ['faith', 'community'], group: 'travel' },
  { emoji: '🌉', name: 'bridge at night', keywords: ['bridge', 'connect'], group: 'travel' },

  { emoji: '📚', name: 'books', keywords: ['read', 'learn'], group: 'objects' },
  { emoji: '📝', name: 'memo', keywords: ['write', 'note'], group: 'objects' },
  { emoji: '📰', name: 'newspaper', keywords: ['news', 'press'], group: 'objects' },
  { emoji: '📢', name: 'loudspeaker', keywords: ['announce', 'alert'], group: 'objects' },
  { emoji: '📣', name: 'megaphone', keywords: ['announce', 'organize'], group: 'objects' },
  { emoji: '📱', name: 'mobile phone', keywords: ['phone', 'text'], group: 'objects' },
  { emoji: '💻', name: 'laptop', keywords: ['computer', 'work'], group: 'objects' },
  { emoji: '🖥️', name: 'desktop computer', keywords: ['computer', 'work'], group: 'objects' },
  { emoji: '⌨️', name: 'keyboard', keywords: ['type', 'computer'], group: 'objects' },
  { emoji: '🎥', name: 'movie camera', keywords: ['video', 'record'], group: 'objects' },
  { emoji: '📅', name: 'calendar', keywords: ['date', 'event'], group: 'objects' },
  { emoji: '📌', name: 'pushpin', keywords: ['pin', 'note'], group: 'objects' },
  { emoji: '📎', name: 'paperclip', keywords: ['attach', 'link'], group: 'objects' },
  { emoji: '🔗', name: 'link', keywords: ['url', 'connect'], group: 'objects' },
  { emoji: '🔍', name: 'magnifying glass', keywords: ['search', 'find'], group: 'objects' },
  { emoji: '💡', name: 'light bulb', keywords: ['idea', 'learn'], group: 'objects' },
  { emoji: '🔔', name: 'bell', keywords: ['alert', 'notify'], group: 'objects' },
  { emoji: '🛠️', name: 'hammer and wrench', keywords: ['tools', 'fix'], group: 'objects' },
  { emoji: '🧰', name: 'toolbox', keywords: ['tools', 'organize'], group: 'objects' },
  { emoji: '🗳️', name: 'ballot box', keywords: ['vote', 'election'], group: 'objects' },
  { emoji: '📊', name: 'bar chart', keywords: ['data', 'stats'], group: 'objects' },
  { emoji: '📈', name: 'chart increasing', keywords: ['growth', 'stats'], group: 'objects' },

  { emoji: '✅', name: 'check mark button', keywords: ['done', 'yes'], group: 'symbols' },
  { emoji: '❌', name: 'cross mark', keywords: ['no', 'stop'], group: 'symbols' },
  { emoji: '⚠️', name: 'warning', keywords: ['alert', 'caution'], group: 'symbols' },
  { emoji: '❓', name: 'question mark', keywords: ['question', 'help'], group: 'symbols' },
  { emoji: '❗', name: 'exclamation mark', keywords: ['urgent', 'important'], group: 'symbols' },
  { emoji: '💬', name: 'speech balloon', keywords: ['talk', 'comment'], group: 'symbols' },
  { emoji: '🗣️', name: 'speaking head', keywords: ['speak', 'voice'], group: 'symbols' },
  { emoji: '👀', name: 'eyes', keywords: ['look', 'watch'], group: 'symbols' },
  { emoji: '🕯️', name: 'candle', keywords: ['vigil', 'remember'], group: 'symbols' },
  { emoji: '✨', name: 'sparkles', keywords: ['magic', 'new'], group: 'symbols' },
  { emoji: '⭐', name: 'star', keywords: ['favorite', 'star'], group: 'symbols' },
  { emoji: '🌟', name: 'glowing star', keywords: ['shine', 'star'], group: 'symbols' },
  { emoji: '💫', name: 'dizzy', keywords: ['star', 'spin'], group: 'symbols' },
  { emoji: '🔴', name: 'red circle', keywords: ['red', 'dot'], group: 'symbols' },
  { emoji: '🟢', name: 'green circle', keywords: ['green', 'dot'], group: 'symbols' },
  { emoji: '🔵', name: 'blue circle', keywords: ['blue', 'dot'], group: 'symbols' },
  { emoji: '⚫', name: 'black circle', keywords: ['black', 'dot'], group: 'symbols' },
  { emoji: '⚪', name: 'white circle', keywords: ['white', 'dot'], group: 'symbols' },
  { emoji: '♻️', name: 'recycling symbol', keywords: ['recycle', 'green'], group: 'symbols' },
  { emoji: '🏳️‍🌈', name: 'rainbow flag', keywords: ['pride', 'lgbtq'], group: 'symbols' },
  { emoji: '🏳️‍⚧️', name: 'transgender flag', keywords: ['pride', 'trans'], group: 'symbols' },
  { emoji: '☮️', name: 'peace symbol', keywords: ['peace', 'antiwar'], group: 'symbols' },
] as const satisfies readonly EmojiEntry[];

export const EMOJI_RECENTS_KEY = 'if-editor-emoji-recents-v1';
const MAX_RECENTS = 8;

/** Read the device-local recent emoji, newest first. Never throws. */
export function readRecentEmoji(): string[] {
  try {
    const raw = globalThis.localStorage?.getItem(EMOJI_RECENTS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .slice(0, MAX_RECENTS);
  } catch {
    return [];
  }
}

/** Remember one selection without letting a storage fault break the editor. */
export function rememberEmoji(emoji: string): string[] {
  const next = [emoji, ...readRecentEmoji().filter((value) => value !== emoji)].slice(
    0,
    MAX_RECENTS
  );
  try {
    globalThis.localStorage?.setItem(EMOJI_RECENTS_KEY, JSON.stringify(next));
  } catch {
    // Private mode or a full quota: recents are a convenience, not data.
  }
  return next;
}

const byEmoji = new Map<string, EmojiEntry>();
for (const entry of EMOJI) byEmoji.set(entry.emoji, entry);

/** Recent characters resolved back to catalogue entries, in display order. */
export function recentEmojiEntries(): EmojiEntry[] {
  return readRecentEmoji()
    .map((emoji) => byEmoji.get(emoji))
    .filter((entry): entry is EmojiEntry => entry !== undefined);
}

/**
 * Search names and keywords. A name-prefix match ranks above a keyword match,
 * so typing "heart" puts the named hearts before the faces that merely mention
 * a heart. An empty query returns the whole catalogue; the picker only calls
 * that path when a category is selected.
 */
export function searchEmoji(query: string, limit = 48): EmojiEntry[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return [...EMOJI];

  return EMOJI.filter(
    (entry) =>
      entry.name.includes(normalized) ||
      entry.group.includes(normalized) ||
      entry.keywords.some((keyword) => keyword.includes(normalized))
  )
    .sort((left, right) => {
      const leftStarts = left.name.startsWith(normalized) ? 0 : 1;
      const rightStarts = right.name.startsWith(normalized) ? 0 : 1;
      return leftStarts - rightStarts || left.name.localeCompare(right.name);
    })
    .slice(0, Math.max(1, limit));
}

/** Entries for one category, preserving the catalogue order. */
export function emojiForGroup(group: EmojiGroupId): EmojiEntry[] {
  return EMOJI.filter((entry) => entry.group === group);
}
