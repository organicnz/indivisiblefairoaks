/**
 * The origin an auth redirect must name.
 *
 * `window.location.origin` is correct on every host the app really serves.
 * The one exception is a wildcard bind address — `http://0.0.0.0:3031` or
 * `http://[::]:3031`. Those are *listen* addresses, not page origins: some
 * browsers refuse them outright, and an insecure context there also breaks
 * hydration. A magic link built from one is dead on arrival — exactly the
 * "0.0.0.0 refused to connect" failure, where the form sent an email whose
 * button pointed at the wildcard address.
 *
 * The configured public origin (`NEXT_PUBLIC_SITE_URL`) is the first
 * fallback, because a deployed build already knows the host it is served on.
 * `localhost` — the same machine for a local run, and on the dev redirect
 * allow-list — is the last one when no usable value is configured. Scheme and
 * port are kept.
 */
const WILDCARD_HOSTS = new Set(['0.0.0.0', '[::]', '::']);

export function authRedirectOrigin(origin: string, configuredOrigin?: string): string {
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    // Not an absolute origin (about:blank, a relative path in a test). Leave
    // it alone: guessing would be worse than returning what the caller had.
    return origin;
  }

  if (!WILDCARD_HOSTS.has(parsed.hostname)) return origin;

  if (configuredOrigin) {
    try {
      const configured = new URL(configuredOrigin);
      // A configured wildcard is the same dead end; do not return it.
      if (!WILDCARD_HOSTS.has(configured.hostname)) return configured.origin;
    } catch {
      // Fall through to localhost.
    }
  }

  parsed.hostname = 'localhost';
  return parsed.origin;
}

/**
 * The one place a sign-in or password-reset callback URL is built.
 *
 * Both `handleAuth` and `handleResetPassword` call this, so a change to the
 * redirect shape cannot leave one of them behind. `next` is encoded, never
 * interpolated raw; the caller passes an already-safe path (`getSafeNextPath`).
 */
export function authCallbackUrl(
  origin: string,
  configuredOrigin: string | undefined,
  next?: string | null
): string {
  const callback = `${authRedirectOrigin(origin, configuredOrigin)}/auth/callback`;
  return next ? `${callback}?next=${encodeURIComponent(next)}` : callback;
}
