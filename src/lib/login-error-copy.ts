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
 */

const GENERIC_LOGIN_ERROR =
  'We could not complete that sign-in request. Request a new link, or sign in with your password.';

const LOGIN_ERROR_COPY: Readonly<Record<string, string>> = {
  invalid_token:
    'That sign-in link is invalid or has already been used. Request a new magic link below.',
  // GoTrue's PKCE callback spelling of an expired or consumed email link.
  otp_expired: 'That email link has expired or was already used. Request a new one below.',
  reset_link_expired:
    'Your password reset link has expired or was already used. Request a new one below and try again.',
  admin_required:
    'Those credentials do not have chapter administrator access. Sign in with an authorized administrator account.',
  access_denied: 'The sign-in request was declined. Request a new link and try again.',
  invalid_request: 'That sign-in request was incomplete. Request a new link and try again.',
  server_error: 'The sign-in service could not complete the request. Try again in a moment.',
  temporarily_unavailable: 'The sign-in service is temporarily unavailable. Try again in a moment.',
  // Supabase also emits this when a confirmation link is opened after the
  // address was already confirmed; the actionable half is the same.
  email_not_confirmed: 'Check your email and open the confirmation link before signing in.',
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
