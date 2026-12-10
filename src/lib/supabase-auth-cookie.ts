/**
 * Supabase's browser client stores the session in `sb-<project-ref>-auth-token`,
 * split into numbered chunks when large. Checking for it before importing the
 * SDK keeps anonymous pages from paying for the auth client.
 *
 * This mirrors the server check in `supabase-server.ts`. Server rendering has no
 * `document`, so the browser keeps the loading skeleton until this effect runs.
 */
const SUPABASE_AUTH_COOKIE_NAME = /^sb-.+-auth-token(?:\.\d+)?$/;
const SUPABASE_AUTH_COOKIE_PARTS = /^(sb-.+-auth-token)(?:\.(\d+))?$/;
const BASE64_PREFIX = 'base64-';

/** One cookie as the browser or Playwright reports it. */
export type SupabaseAuthCookie = { name: string; value: string };

/** The parts of a stored session this project relies on. */
export type SupabaseAuthSession = {
  access_token: string;
  refresh_token: string;
  expires_at?: number;
  [key: string]: unknown;
};

export function isSupabaseAuthCookieName(name: string): boolean {
  return SUPABASE_AUTH_COOKIE_NAME.test(name);
}

/**
 * Decode the `base64-` value @supabase/ssr writes, including base64url.
 *
 * `atob` is a Web standard and works in the browser, on the Edge runtime, in
 * Bun and in the e2e runner; `Buffer` does not exist in the first two.
 */
function decodeBase64Url(value: string): string | null {
  try {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    return atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  } catch {
    return null;
  }
}

/**
 * Read a complete session from the auth cookies, or null.
 *
 * @supabase/ssr splits `sb-<ref>-auth-token` into numbered chunks when the
 * value is larger than 3180 bytes. It treats a missing chunk as absent: the
 * decoded value is not valid JSON. A name-only check cannot see that, which
 * is how a test can pass the cookie gate and then send a request with no
 * session. This mirrors `combineChunks` and `decodeChunkedCookieValue` in
 * `@supabase/ssr`: a base cookie wins, otherwise chunks must start at 0 and be
 * contiguous; the joined value must be a JSON session with both tokens.
 */
export function parseSupabaseAuthSession(
  cookies: readonly SupabaseAuthCookie[]
): SupabaseAuthSession | null {
  const groups = new Map<string, { base?: string; chunks: Map<number, string> }>();
  for (const cookie of cookies) {
    const match = SUPABASE_AUTH_COOKIE_PARTS.exec(cookie.name);
    if (!match) continue;
    let group = groups.get(match[1]);
    if (!group) {
      group = { chunks: new Map() };
      groups.set(match[1], group);
    }
    if (match[2] === undefined) group.base = cookie.value;
    else group.chunks.set(Number(match[2]), cookie.value);
  }

  for (const group of groups.values()) {
    let encoded = group.base;
    if (encoded === undefined) {
      if (group.chunks.size === 0) continue;
      const indexes = [...group.chunks.keys()].sort((a, b) => a - b);
      if (indexes[0] !== 0 || indexes.some((value, index) => value !== index)) continue;
      encoded = indexes.map((index) => group.chunks.get(index)).join('');
    }

    let decoded = encoded;
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // The value is already raw; a malformed percent escape is not a session.
    }
    if (decoded.startsWith(BASE64_PREFIX)) {
      const value = decodeBase64Url(decoded.slice(BASE64_PREFIX.length));
      if (value === null) continue;
      decoded = value;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(decoded);
    } catch {
      continue;
    }
    if (typeof parsed !== 'object' || parsed === null) continue;
    const session = parsed as Record<string, unknown>;
    if (typeof session.access_token !== 'string' || session.access_token.length === 0) continue;
    if (typeof session.refresh_token !== 'string' || session.refresh_token.length === 0) continue;
    return session as SupabaseAuthSession;
  }

  return null;
}

/**
 * True when the browser's cookie jar holds a complete, parseable session.
 *
 * The login form and the MFA gate can use this before a full navigation; the
 * e2e helper uses the same parser on the Playwright cookie jar.
 */
export function hasCompleteSupabaseAuthSession(): boolean {
  if (typeof document === 'undefined') return false;

  const cookies = document.cookie.split(';').map((entry) => {
    const index = entry.indexOf('=');
    return {
      name: index < 0 ? entry.trim() : entry.slice(0, index).trim(),
      value: index < 0 ? '' : entry.slice(index + 1),
    };
  });
  return parseSupabaseAuthSession(cookies) !== null;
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
