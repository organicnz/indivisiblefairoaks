// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  countEditorialWords,
  editorialReadingMinutes,
  editorialReadingStatsFromHtml,
  editorialReadingStatsFromText,
} from '@/lib/editorial-metrics';

describe('editorial reading metrics', () => {
  it('counts words in the rendered text, not the markup', () => {
    // "Join us Saturday at noon" is five words; <strong> must not become a token.
    expect(
      editorialReadingStatsFromHtml('<p>Join us <strong>Saturday</strong> at noon</p>')
    ).toEqual({ words: 5, minutes: 1 });
  });

  it('returns zero for empty or markup-only input', () => {
    expect(editorialReadingStatsFromHtml('')).toEqual({ words: 0, minutes: 0 });
    expect(editorialReadingStatsFromHtml('<div></div>')).toEqual({ words: 0, minutes: 0 });
  });

  it('rounds up to at least one minute for any real content', () => {
    // "0 min read" reads as broken rather than as brevity.
    expect(editorialReadingStatsFromHtml('<p>One</p>').minutes).toBe(1);
  });

  it('scales at 200 words per minute and never under-reports a partial minute', () => {
    const body = (words: number) => `<p>${'word '.repeat(words).trim()}</p>`;
    expect(editorialReadingStatsFromHtml(body(200))).toEqual({ words: 200, minutes: 1 });
    expect(editorialReadingStatsFromHtml(body(201)).minutes).toBe(2);
    expect(editorialReadingStatsFromHtml(body(660))).toEqual({ words: 660, minutes: 4 });
  });

  it('keeps adjacent blocks and line breaks from fusing words', () => {
    expect(editorialReadingStatsFromHtml('<p>one</p><p>two</p>').words).toBe(2);
    expect(editorialReadingStatsFromHtml('<p>one<br>two</p>').words).toBe(2);
    expect(editorialReadingStatsFromHtml('<ul><li>water</li><li>bottles</li></ul>').words).toBe(2);
  });

  it('decodes entities and ignores punctuation-only tokens', () => {
    expect(editorialReadingStatsFromHtml('<p>one&nbsp;two</p>').words).toBe(2);
    expect(editorialReadingStatsFromHtml('<p>Salt &amp; Pepper</p>').words).toBe(2);
    expect(editorialReadingStatsFromHtml('<p>don&#8217;t stop</p>').words).toBe(2);
    expect(editorialReadingStatsFromHtml('<p>don&#x2019;t stop</p>').words).toBe(2);
    expect(countEditorialWords('— • ·')).toBe(0);
  });

  it('keeps apostrophes and hyphens inside a word', () => {
    expect(countEditorialWords("chapter's don't-stop")).toBe(2);
  });

  it('serves plain-text surfaces from the same rule', () => {
    expect(editorialReadingStatsFromText('  One two  ')).toEqual({ words: 2, minutes: 1 });
    expect(editorialReadingMinutes(0)).toBe(0);
  });
});
