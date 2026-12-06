// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { validateLinkTarget } from '@/lib/trusted-links';

/**
 * `validateLinkTarget` is the editor's entry rule and `sanitizeWPContent`'s
 * trusted-domain rule. If the two ever disagree the author finds out by
 * publishing: the link looks fine in the editor and is then stripped from the
 * page. These cases pin the editor's side of that contract, and
 * `sanitize.test.ts` pins the other.
 */
describe('validateLinkTarget', () => {
  it('accepts site-relative paths', () => {
    expect(validateLinkTarget('/contact')).toEqual({ ok: true, href: '/contact' });
    expect(validateLinkTarget('/voter-info')).toEqual({ ok: true, href: '/voter-info' });
    expect(validateLinkTarget('/news/2026/spring-rally')).toEqual({
      ok: true,
      href: '/news/2026/spring-rally',
    });
  });

  it('accepts the apex and its subdomains over https', () => {
    expect(validateLinkTarget('https://indivisiblefairoaks.org/about')).toEqual({
      ok: true,
      href: 'https://indivisiblefairoaks.org/about',
    });
    expect(validateLinkTarget('https://test.indivisiblefairoaks.org/')).toEqual({
      ok: true,
      href: 'https://test.indivisiblefairoaks.org/',
    });
    expect(validateLinkTarget('http://indivisiblefairoaks.org').ok).toBe(true);
  });

  it('rejects external hosts, which the sanitizer would strip on publish', () => {
    const result = validateLinkTarget('https://example.com/page');
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toMatch(/removed when the page is published/);
  });

  it('rejects a lookalike host that merely contains the domain', () => {
    // The classic suffix-matching bug: `evil-indivisiblefairoaks.org` ends with the
    // string but is not the domain.
    expect(validateLinkTarget('https://evil-indivisiblefairoaks.org').ok).toBe(false);
    expect(validateLinkTarget('https://indivisiblefairoaks.org.evil.com').ok).toBe(false);
  });

  it('rejects protocol-relative URLs', () => {
    // `//evil.com` looks like a path but is a host. Accepting it would be a hole.
    expect(validateLinkTarget('//example.com').ok).toBe(false);
  });

  it('rejects non-http schemes', () => {
    for (const href of [
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
    ]) {
      expect(validateLinkTarget(href).ok, href).toBe(false);
    }
  });

  it('accepts mailto, tel and in-page anchors', () => {
    expect(validateLinkTarget('mailto:contact@indivisiblefairoaks.org')).toEqual({
      ok: true,
      href: 'mailto:contact@indivisiblefairoaks.org',
    });
    expect(validateLinkTarget('tel:+19165550199')).toEqual({ ok: true, href: 'tel:+19165550199' });
    expect(validateLinkTarget('#agenda')).toEqual({ ok: true, href: '#agenda' });
  });

  it('rejects an empty value with an actionable message', () => {
    const result = validateLinkTarget('   ');
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toBe('Enter a link');
  });

  it('rejects a bare word rather than guessing at a protocol', () => {
    const result = validateLinkTarget('indivisiblefairoaks.org');
    expect(result.ok).toBe(false);
    expect(result.ok === false && result.reason).toMatch(/not a URL/);
  });
});
