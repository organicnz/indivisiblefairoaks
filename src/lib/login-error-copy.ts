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
 * owns; anything else gets one generic sentence. The code itself is never
 * echoed, not even truncated — `Token_expired` and a sentence about wiring money
 * are the same shape to this module, and only one of them should reach a
 * volunteer as if the site said it.
 *
 * The keys are lowercase because Supabase's callback uses snake_case
 * (`otp_expired`) while this repository's own redirects use
 * `Invalid_Token` / `admin_required`. Matching case-insensitively means a
 * change of spelling in one caller cannot silently downgrade a specific
 * message to the generic one.
 *
 * Every key names a producer that can actually reach `/login`:
 * `Invalid_Token` from `auth/callback/route.ts` and `reset_link_expired` from
 * `use-password-update.ts`. Those are the only two redirects that name this
 * page: the callback maps every GoTrue failure — expired links, denied consent,
 * a broken exchange — onto `Invalid_Token` before redirecting, and
 * `admin-auth.ts` sends `admin_required` to `/account`, not here. Keeping copy
 * for a code nothing emits is how a map like this grows strings nobody can
 * reach and a comment nobody can trust; adding a key means adding its caller in
 * the same change.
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
  return LOGIN_ERROR_COPY[code] ?? GENERIC_LOGIN_ERROR;
}
