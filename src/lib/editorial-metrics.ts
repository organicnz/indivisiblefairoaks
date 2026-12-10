/**
 * One definition of a word and a reading minute, for every authoring surface.
 *
 * The content editor, the news and bulletin summaries, the inline visual
 * editor and the email composer each used to count for themselves: two rates
 * (220 and 200 words per minute), two roundings (`round` and `ceil`) and three
 * tokenizers, so the same draft reported different numbers depending on where
 * the author looked. The rule lives here now.
 */

import { stripTags } from '@/lib/blocks';

/** Average adult reading speed. Every surface reports this figure. */
const WORDS_PER_MINUTE = 200;

type EditorialReadingStats = {
  words: number;
  minutes: number;
};

/**
 * Count words the way prose reads: letters and numbers, with an internal
 * apostrophe or hyphen kept inside its word ("don't-stop" is one word). A dash
 * or bullet on its own is punctuation, not a word.
 */
export function countEditorialWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

/**
 * Round up: a piece that takes 1 minute 10 seconds is not "1 min read", and
 * "0 min read" reads as broken rather than as brevity.
 */
export function editorialReadingMinutes(words: number): number {
  return words === 0 ? 0 : Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

/** Stats for a plain-prose surface such as the email composer. */
export function editorialReadingStatsFromText(text: string): EditorialReadingStats {
  const words = countEditorialWords(text);
  return { words, minutes: editorialReadingMinutes(words) };
}

/**
 * Stats for a stored block body.
 *
 * Tags become spaces before `stripTags` so two adjacent blocks cannot fuse
 * into one word; `stripTags` then applies the block serializer's entity and
 * `<br>` rules, so the count matches what the reader sees.
 */
export function editorialReadingStatsFromHtml(html: string): EditorialReadingStats {
  return editorialReadingStatsFromText(stripTags(html.replace(/<[^>]*>/g, ' ')));
}
