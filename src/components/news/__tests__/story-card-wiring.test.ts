// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');
const stripComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('StoryCard ownership boundary', () => {
  it('owns the shared story-card anatomy without taking over search, auth or persistence', () => {
    const source = stripComments(read('src/components/news/StoryCard.tsx'));

    expect(source).toContain('export function StoryCard(');
    for (const owned of [
      'GalleryImage',
      'PostDate',
      'AdminEditLink',
      'HighlightedText',
      'NewsSearchExcerpt',
      'StoryCardFooter',
      'Lead story',
      'Story image unavailable',
    ]) {
      expect(source).toContain(owned);
    }
    expect(source).not.toMatch(
      /useNewsSearch|useEditContext|createPublicClient|countEditorialWords|fetch\(/
    );
  });

  it('keeps LeadStory and PostCard as thin StoryCard adapters', () => {
    const consumers = [
      ['src/components/news/LeadStory.tsx', 'lead'],
      ['src/components/news/PostCard.tsx', 'card'],
    ] as const;

    for (const [path, variant] of consumers) {
      const source = stripComments(read(path));
      expect(source).toContain("import { StoryCard } from './StoryCard'");
      expect(source).toContain(`variant="${variant}"`);
      expect(source).not.toMatch(
        /<(?:article|h3|p|GalleryImage|PostDate|AdminEditLink|HighlightedText|NewsSearchExcerpt|StoryCardFooter)\b/
      );
      expect(source).not.toMatch(
        /from 'next\/link'|from '@\/components\/gallery|from '@\/components\/ui\/|from '\.\/NewsPostMeta'|from '\.\/StoryCardFooter'|from '@\/lib\/content'/
      );
    }
  });
});
