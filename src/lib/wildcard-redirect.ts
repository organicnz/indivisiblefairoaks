import { authRedirectOrigin } from '@/lib/auth-origin';

/**
 * The target for a login document opened at a wildcard bind address.
 *
 * The dev server binds all interfaces, so it prints a Network URL such as
 * `http://0.0.0.0:3031`. That is a listen address, not a page origin:
 * Chromium classifies it as the public address space, blocks the page's own
 * loopback CSS and fonts under Private Network Access, and React never
 * hydrates. The form then stays disabled even though the server is healthy.
 *
 * The target comes from `NEXT_PUBLIC_SITE_URL` (the same variable the auth
 * callback uses), so a custom dev port or scheme needs no code change.
 * `authRedirectOrigin` falls back to localhost only when the variable is
 * unset, and leaves a real host untouched. `next` is kept on the redirect:
 * an admin deep link must not lose its destination on the way to localhost.
 */
export function devLoginRedirectUrl(
  host: string | null,
  configuredOrigin?: string,
  next?: string | null
): string | null {
  if (!host) return null;

  const current = new URL(`http://${host}/login`);
  const target = authRedirectOrigin(current.origin, configuredOrigin);
  if (target === current.origin) return null;

  const loginUrl = `${target}/login`;
  return next ? `${loginUrl}?next=${encodeURIComponent(next)}` : loginUrl;
}
