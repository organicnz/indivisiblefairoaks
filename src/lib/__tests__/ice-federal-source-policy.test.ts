// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseNewsFeedPayload } from '@/lib/ice-crawl-discovery';
import {
  FEDERAL_NEWSROOM_DOMAINS,
  FEDERAL_NEWSROOM_URL_REGEX,
  FEDERAL_SOURCE_BLOCK_MESSAGE,
  isFederalNewsroomUrl,
} from '../../../supabase/functions/_shared/ice-source-policy';

const FEED = `<rss version="2.0"><channel>
  <item>
    <title>ICE arrests 12 in a federal operation</title>
    <link>https://www.ice.gov/news/releases/example</link>
    <description>Immigration enforcement operation.</description>
    <pubDate>Mon, 01 Dec 2026 12:00:00 GMT</pubDate>
  </item>
  <item>
    <title>ICE arrests 12 in a local operation</title>
    <link>https://example.com/local-ice-report</link>
    <description>Immigration enforcement operation.</description>
    <pubDate>Mon, 01 Dec 2026 12:00:00 GMT</pubDate>
  </item>
</channel></rss>`;

describe('federal ICE newsroom exclusion', () => {
  it('rejects the four federal domains and their subdomains without matching lookalikes', () => {
    for (const host of [
      'ice.gov',
      'www.ice.gov',
      'news.dhs.gov',
      'justice.gov',
      'cbp.gov',
      'ice.gov.',
    ]) {
      expect(isFederalNewsroomUrl(`https://${host}/report`)).toBe(true);
    }
    expect(isFederalNewsroomUrl('https://ice.gov.example/report')).toBe(false);
    expect(isFederalNewsroomUrl('https://example.com/ice.gov')).toBe(false);
    expect(isFederalNewsroomUrl('not a URL')).toBe(false);
  });

  it('drops a federal item from an RSS feed while retaining an independent report', () => {
    const candidates = parseNewsFeedPayload(FEED, { id: 'test', label: 'Test publisher' });
    expect(candidates.map(({ url }) => url)).toEqual(['https://example.com/local-ice-report']);
  });

  it('publishes the stable permanent-failure message', () => {
    expect(FEDERAL_SOURCE_BLOCK_MESSAGE).toBe('Federal newsroom sources are excluded.');
  });

  it('matches only a federal newsroom host in the public-read regex', () => {
    const matches = (url: string) => new RegExp(FEDERAL_NEWSROOM_URL_REGEX, 'i').test(url);

    for (const url of [
      'https://ice.gov',
      'https://www.ice.gov/news/releases/example',
      'http://news.dhs.gov/report',
      'https://sub.justice.gov:443/a',
      'https://cbp.gov/?x=1',
      'https://ice.gov./report',
      'https://user:pass@www.ice.gov/report',
    ]) {
      expect(matches(url), url).toBe(true);
    }

    // These are independent URLs. LIKE patterns ending in `/%` would match
    // every one of them because `%` crosses `/`; the anchored regex must not.
    for (const url of [
      'https://ice.gov.example/report',
      'https://example.com/ice.gov',
      'https://example.com/?next=https://www.ice.gov/x',
      'https://example.com/story/foo.ice.gov/bar',
      'https://evilice.gov/report',
      'https://notice.gov/report',
      'https://example.com/#ice.gov',
    ]) {
      expect(matches(url), url).toBe(false);
    }
  });

  it('keeps the database policy aligned with the shared domain list', () => {
    const migration = readFileSync(
      new URL(
        '../../../supabase/migrations/20261201120000_exclude_federal_ice_newsrooms.sql',
        import.meta.url
      ),
      'utf8'
    );

    for (const domain of FEDERAL_NEWSROOM_DOMAINS) {
      expect(migration).toContain(domain.split('.')[0]);
    }
    expect(migration).toContain('(ice|dhs|justice|cbp)');
    // The SQL function and the app read guard must stay byte-for-byte the same
    // expression, not merely similar. The test reads the migration so a drift
    // in either owner fails here instead of hiding rows differently in each.
    expect(migration).toContain(FEDERAL_NEWSROOM_URL_REGEX);
    // At least one label is optional and repeated, so nested subdomains are
    // covered by the SQL constraint as well as the TypeScript policy.
    expect(migration).toContain(String.raw`([^/?#@:]+\.)*`);
    expect(migration).toContain('ice_crawl_sources_federal_disabled');
    expect(migration).toContain('ice_newsroom_report_publish');
  });
});
