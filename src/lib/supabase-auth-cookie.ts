/**
 * Supabase's browser client stores the session in `sb-<project-ref>-auth-token`,
 * split into numbered chunks when large. Checking for it before importing the
 * SDK keeps anonymous pages from paying for the auth client.
 *
 * This mirrors the server check in `supabase-server.ts`. Server rendering has no
 * `document`, so the browser keeps the loading skeleton until this effect runs.
 */
const SUPABASE_AUTH_COOKIE_NAME = /^sb-.+-auth-token(?:\.\d+)?$/;

export function isSupabaseAuthCookieName(name: string): boolean {
  return SUPABASE_AUTH_COOKIE_NAME.test(name);
}

export function hasSupabaseAuthCookie(): boolean {
  if (typeof document === 'undefined') return false;

  return document.cookie.split(';').some((cookie) => {
    const name = cookie.split('=')[0]?.trim();
    return name ? isSupabaseAuthCookieName(name) : false;
  });
}

/**
 * A magic link can return its session in the URL fragment instead of the
 * `?code=` query. Browsers never send a fragment to the server, so the
 * callback route cannot exchange it. It forwards to `/login`, where the
 * browser auth client must consume the fragment itself.
 *
 * Keep the check narrow: only the parameters supabase-js writes for an
 * implicit sign-in count. An arbitrary `#section` must not load the auth SDK.
 */
export function hasAuthHash(hash: string): boolean {
  return /(?:^#|&)(?:access_token|refresh_token|error|error_code|error_description)=/.test(hash);
}
