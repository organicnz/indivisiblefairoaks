import { stripTags } from '@/lib/blocks';
import { countEditorialWords } from '@/lib/editorial-metrics';

/** The one inline-HTML word and character count for composer rich-text blocks. */
export function richTextStats(html: string): { words: number; chars: number } {
  const text = stripTags(html);
  return { words: countEditorialWords(text), chars: text.length };
}
