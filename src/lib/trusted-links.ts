/**
 * The site's outbound-link rule, in one place.
 *
 * `sanitizeWPContent` drops an `<a>` whose href is not on this list, at render.
 * The editor has to apply the *same* rule at the point of entry, because the
 * alternative is an author who types a link, sees it render perfectly in the
 * editor, and finds it silently missing from the published page.
 *
 * ## Why this is a module and not three constants
 *
 * It was three, and they had already drifted. The sanitizer allowed twelve
 * domains. The block link editor allowed one, and `isSafeHref` in `BlockEditor`
 * allowed one more copy of that one, hardcoded. So an author could not link to
 * `indivisible.org` (the national organization), `actblue.com` or
 * `mobilize.us` — all of which the sanitizer would have kept — and the editor
 * told them "External links are removed when the page is published", which was
 * false for eleven of the twelve.
 *
 * The failure mode of a duplicated allowlist is not a build error. It is a
 * volunteer quietly believing the site is more restrictive than it is, and
 * another one losing a link they could have kept. Both are worse than the thing
 * the list is for.
 *
 * Everything here is a pure function over a string, so the editor can import it
 * without pulling the sanitizer or its `sanitize-html` dependency into a client
 * bundle.
 */

export const TRUSTED_DOMAINS = [
  'indivisiblefairoaks.org',
  'i0.wp.com',
  'i1.wp.com',
  'i2.wp.com',
  'supabase.co',
  'stripe.com',
  'mobilize.us',
  'actblue.com',
  'indivisible.org',
  'indivisibleca.org',
  // Sister Indivisible chapters and the regional allies restored from the
  // chapter's Google Sites Links page (issue #150). Same class as
  // `indivisible.org` above: organizations the chapter vouches for by
  // publishing them, which an author may also reference from CMS bodies.
  'indivisiblesacramento.com',
  'indivisibleyolo.org',
  'indivisible-roseville-ca.org',
  'indivisibleeldorado.org',
  'indivisibleegt.com',
  '5calls.org',
  'norcalresist.org',
  'ardems.org',
  // Sea Cleaners mission partner (donation links live in CharitySection and CMS content).
  'seacleaners.org.nz',
  'givealittle.co.nz',
] as const;

/** Suffix match, so `www.` and subdomains of a trusted domain are covered. */
export function isTrustedHost(host: string): boolean {
  const normalized = host.trim().toLowerCase().replace(/\.$/, '');
  if (!normalized) return false;
  return TRUSTED_DOMAINS.some((d) => normalized === d || normalized.endsWith(`.${d}`));
}

/**
 * Whether an href may appear in an outbound link the CMS publishes.
 *
 * Takes the href itself and parses absolute and protocol-relative URLs with
 * `URL`, so the host is the one a browser resolves — not a regex's idea of it.
 * The sanitizer and every editor entry point call this same predicate.
 */
export function isTrustedLinkHref(href: string): boolean {
  const value = href.trim();
  if (!value) return false;
  // The sanitizer drops any href containing a backslash, because browsers can
  // treat it as a path separator and resolve `https://trusted\@evil` as a
  // different host. Refuse it here rather than let the editor keep a link the
  // published page will delete.
  if (value.includes('\\')) return false;

  // Site-relative (rooted or dot-relative), fragment, and the two schemes
  // that address no host. Dot-relative links resolve against the current page
  // and are as safe as `/contact`; the sanitizer keeps both.
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  if (value.startsWith('./') || value.startsWith('../')) return true;
  if (value.startsWith('#')) return true;
  if (/^(mailto|tel):/i.test(value)) return true;

  // Parse both absolute and protocol-relative URLs with the URL parser rather
  // than extracting a host by regex. The regex form treated the text before `@`
  // as the host, so `https://indivisible.org:443@evil.com` looked trusted while
  // a browser resolved it to `evil.com`.
  const isProtocolRelative = value.startsWith('//');
  if (!isProtocolRelative && !/^https?:\/\//i.test(value)) return false;

  let url: URL;
  try {
    url = new URL(isProtocolRelative ? `https:${value}` : value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (url.username || url.password) return false;
  return isTrustedHost(url.hostname);
}

export type LinkTargetValidation = { ok: true; href: string } | { ok: false; reason: string };

/**
 * The one place a link value is normalized and checked before it can enter
 * authored HTML. Callers get either the trimmed href or the exact reason to
 * show the author; they cannot accidentally keep only half of the rule.
 */
export function validateLinkTarget(value: string): LinkTargetValidation {
  const href = value.trim();
  const reason = untrustedLinkReason(href);
  return reason ? { ok: false, reason } : { ok: true, href };
}

/**
 * The reason to show an author, or `null` when the href is fine.
 *
 * Wording is part of the contract: it must not claim a link *will* be removed
 * when the sanitizer would in fact have kept it.
 */
export function untrustedLinkReason(href: string): string | null {
  if (isTrustedLinkHref(href)) return null;
  const value = href.trim();
  if (!value) return 'Enter a link';
  if (value.includes('\\')) {
    return 'Links cannot contain a backslash. Use a forward slash.';
  }
  const isProtocolRelative = value.startsWith('//');
  let url: URL | null = null;
  try {
    url = new URL(isProtocolRelative ? `https:${value}` : value);
  } catch {}
  if (url && (url.username || url.password)) {
    return 'Links cannot include a username or password. Use a plain https://… URL.';
  }
  if (isProtocolRelative) return 'Use a full https:// URL, or a path like /contact';
  if (!url) return 'That is not a URL. Try https://… or /contact';
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return 'Only http and https links are allowed';
  }
  return (
    'Links to other sites are removed when the page is published. ' +
    'Link to a page on this site instead.'
  );
}
