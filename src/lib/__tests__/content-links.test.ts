// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { brokenInternalLinks, collectInternalLinks, normalizeHost } from '@/lib/content-links';

/**
 * The publish link rule.
 *
 * It exists because nothing else looks at a body's site links: the sanitizer
 * keeps a root-relative href and the public route renders it, so a link to a
 * page that is not there ships silently. These pin what the rule counts as a
 * site link, what it leaves alone, and what it reports.
 */

const hosts = ['indivisiblefairoaks.org'];
const known = ['voter-info', 'about', 'news'];

const check = (html: string, slugs: string[] = known) =>
  brokenInternalLinks(html, { knownSlugs: slugs, siteHosts: hosts });

describe('collectInternalLinks', () => {
  it('resolves a root-relative path', () => {
    const links = collectInternalLinks('<a href="/voter-info">Voter info</a>', hosts);
    expect(links).toEqual([{ href: '/voter-info', text: 'Voter info', path: '/voter-info' }]);
  });

  it('treats an absolute URL on this site as a site link, with or without www', () => {
    const links = collectInternalLinks(
      '<a href="https://indivisiblefairoaks.org/voter-info">One</a>' +
        '<a href="https://www.indivisiblefairoaks.org/about/">Two</a>',
      hosts
    );
    expect(links.map((link) => link.path)).toEqual(['/voter-info', '/about']);
  });

  it('ignores another host', () => {
    expect(
      collectInternalLinks('<a href="https://indivisible.org/take-action">National</a>', hosts)
    ).toEqual([]);
  });

  it('ignores a deeper path, which is a coded route and not a CMS slug', () => {
    expect(collectInternalLinks('<a href="/newsletters/spring-2026">Issue</a>', hosts)).toEqual([]);
  });

  it('ignores links that address no page', () => {
    const html =
      '<a href="#top">Top</a><a href="mailto:contact@indivisiblefairoaks.org">Mail</a>' +
      '<a href="tel:+19165550100">Call</a><a href="contact">Relative</a>';
    expect(collectInternalLinks(html, hosts)).toEqual([]);
  });

  it('strips the query and the fragment', () => {
    const links = collectInternalLinks(
      '<a href="/voter-info?ref=news#dates">Voter info</a>',
      hosts
    );
    expect(links.map((link) => link.path)).toEqual(['/voter-info']);
  });

  it('collapses duplicates to the first anchor', () => {
    const links = collectInternalLinks(
      '<a href="/voter-info">First</a><a href="/voter-info">Second</a>',
      hosts
    );
    expect(links).toHaveLength(1);
    expect(links[0]?.text).toBe('First');
  });

  it('reads the label as text, and falls back to the path', () => {
    const links = collectInternalLinks(
      '<a href="/about"><strong>About</strong> &amp; us</a><a href="/news"><img src="x.png"></a>',
      hosts
    );
    expect(links.map((link) => link.text)).toEqual(['About & us', '/news']);
  });

  it('decodes an escaped href before reading it', () => {
    const links = collectInternalLinks('<a href="/about?a=1&amp;b=2">About</a>', hosts);
    expect(links.map((link) => link.path)).toEqual(['/about']);
  });

  it('ignores a commented-out anchor and an attribute that only ends in href', () => {
    const html = '<!-- <a href="/missing">Old</a> --><a data-href="/also-missing">Not a link</a>';
    expect(collectInternalLinks(html, hosts)).toEqual([]);
  });
});

describe('brokenInternalLinks', () => {
  it('reports a path with no page and counts what it checked', () => {
    const report = check('<a href="/about">About</a><a href="/not-a-page">Plan</a>');
    expect(report.checked).toBe(2);
    expect(report.broken).toEqual([{ href: '/not-a-page', text: 'Plan', path: '/not-a-page' }]);
  });

  it('accepts a coded route as a destination', () => {
    // `knownSlugs` carries every route and legacy path through
    // `unreachableContentSlugs()`, so `/news` resolves without a content row.
    expect(check('<a href="/news">News</a>').broken).toEqual([]);
  });

  it('never reports the homepage', () => {
    expect(check('<a href="/">Home</a>', []).broken).toEqual([]);
  });

  it('reports a path whose case does not match the stored slug', () => {
    // The route compares `content.slug` with an equality filter, so `/About`
    // lands on the soft 404 even though `about` exists.
    expect(check('<a href="/About">About</a>').broken.map((link) => link.path)).toEqual(['/About']);
  });

  it('reads the same destination once', () => {
    const report = check(
      '<a href="/missing">One</a><a href="https://indivisiblefairoaks.org/missing/">Two</a>'
    );
    expect(report.checked).toBe(1);
    expect(report.broken).toHaveLength(1);
  });

  it('reports nothing for a body with no site links', () => {
    expect(check('<p>No links here.</p>')).toEqual({ broken: [], checked: 0 });
  });
});

describe('normalizeHost', () => {
  it('treats www, case and a trailing dot as one host', () => {
    expect(normalizeHost('WWW.IndivisibleFairOaks.org.')).toBe('indivisiblefairoaks.org');
  });
});
