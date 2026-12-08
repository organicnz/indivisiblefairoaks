/**
 * The client mirror of Supabase's per-address email cooldown.
 *
 * Supabase owns the real limit; this only keeps the form from spending a
 * scarce quota slot on a retry the server will refuse. It is deliberately a
 * single deadline rather than a per-address map: storing an email address in
 * localStorage would leave PII on a shared browser, and a conservative global
 * pause is the safer trade for a limit measured in seconds.
 *
 * The value is an absolute epoch deadline, not a remaining duration, so a
 * reload, a new tab or a backgrounded timer all read the same answer.
 */

const STORAGE_KEY = 'ifo:auth-email-cooldown:v1';

/** Supabase clamps email cooldowns to an hour; anything longer is corrupt. */
export const AUTH_COOLDOWN_MAX_MS = 60 * 60 * 1000;

export type AuthCooldownStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function getLocalStorage(): AuthCooldownStorage | null {
  try {
    // Private-mode Safari and some embedded webviews throw on access rather
    // than returning null, so this is a try/catch and not a feature check.
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/**
 * The active deadline, or 0 when there is none.
 *
 * An expired, malformed or implausibly distant value is removed rather than
 * merely ignored: leaving it would make the next read repeat the same work and
 * would keep a corrupt entry alive indefinitely.
 */
export function readAuthCooldown(
  now: number = Date.now(),
  storage: AuthCooldownStorage | null = getLocalStorage()
): number {
  if (!storage) return 0;
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return 0;
    const until = Number(raw);
    if (!Number.isFinite(until) || until <= now || until - now > AUTH_COOLDOWN_MAX_MS) {
      storage.removeItem(STORAGE_KEY);
      return 0;
    }
    return until;
  } catch {
    return 0;
  }
}

/**
 * Store a deadline. An already-expired or out-of-range value clears the entry
 * instead of persisting something the next read must reject.
 */
export function writeAuthCooldown(
  until: number,
  now: number = Date.now(),
  storage: AuthCooldownStorage | null = getLocalStorage()
): void {
  if (!storage) return;
  if (!Number.isFinite(until) || until <= now || until - now > AUTH_COOLDOWN_MAX_MS) {
    clearAuthCooldown(storage);
    return;
  }
  try {
    storage.setItem(STORAGE_KEY, String(until));
  } catch {
    // A full or disabled storage must not break sign-in. The server still
    // enforces the real limit; this guard is only an optimization.
  }
}

export function clearAuthCooldown(storage: AuthCooldownStorage | null = getLocalStorage()): void {
  if (!storage) return;
  try {
    storage.removeItem(STORAGE_KEY);
  } catch {
    // Nothing useful to do; the entry is disposable.
  }
}
