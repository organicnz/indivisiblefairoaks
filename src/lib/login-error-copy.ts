/**
 * Fixed copy for the codes that can arrive on `/login?error=…`.
 *
 * The page used to print `errorParam.replace(/_/g, ' ')`, which turned any
 * string in the URL into site copy. A link to
 * `/login?error=Your%20account%20is%20locked…` therefore rendered as a
 * legitimate-looking error written by whoever sent the link — a ready-made
 * phishing script on the chapter's own domain. The value is attacker-controlled
 * by construction: it is the only part of a failed magic-link callback that an
 * outsider chooses.
 *
 * So this is an allowlist, not a formatter. A known code gets copy the site
 * owns; anything else gets one generic sentence, and the value is never echoed,
 * not even truncated.
 *
 * Two codes reach this page, each with its producer named. `Invalid_Token` comes
 * from `auth/callback/route.ts`, which maps every GoTrue failure — an expired
 * link, denied consent, a broken exchange — onto that one code before
 * redirecting. `reset_link_expired` comes from `use-password-update.ts`.
 * `admin_required` is sent to `/account`, not here. Adding a key means adding
 * the caller that emits it; copy for a code nothing produces is how a map like
 * this grows strings nobody can reach and a rationale nobody can trust.
 *
 * Keys are lowercase for case-insensitive matching: `Invalid_Token` keeps its
 * capitalisation at the redirect that emits it, and a caller writing
 * `invalid_token` must not silently fall through to the generic sentence.
 */

const GENERIC_LOGIN_ERROR =
  'We could not complete that sign-in request. Request a new link, or sign in with your password.';

const LOGIN_ERROR_COPY: Readonly<Record<string, string>> = {
  invalid_token:
    'That sign-in link is invalid or has already been used. Request a new magic link below.',
  reset_link_expired:
    'Your password reset link has expired or was already used. Request a new one below and try again.',
};

/**
 * The sentence to show for an `?error=` value, or `null` when there is none.
 *
 * Unknown codes deliberately collapse to one sentence. A caller cannot opt out
 * of the allowlist by passing a longer string: the value is only ever a key.
 */
export function describeLoginErrorCode(value: string | null | undefined): string | null {
  if (!value) return null;
  const code = value.trim().toLowerCase();
  if (!code) return null;
  // A plain object inherits `constructor` and `__proto__`; indexing it with an
  // attacker-chosen key would return a function or an object, which the form
  // would then render as copy. Only the map's own entries count.
  return Object.hasOwn(LOGIN_ERROR_COPY, code) ? LOGIN_ERROR_COPY[code] : GENERIC_LOGIN_ERROR;
}
