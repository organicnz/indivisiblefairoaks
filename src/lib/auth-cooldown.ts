/**
 * The client mirror of Supabase's per-address email cooldown, kept as a
 * conservative site-wide deadline.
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

export const AUTH_COOLDOWN_STORAGE_KEY = 'ifo:auth-email-cooldown:v1';

/** Supabase clamps email cooldowns to an hour; anything longer is corrupt. */
export const AUTH_COOLDOWN_MAX_MS = 60 * 60 * 1000;

export type AuthCooldownStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function getLocalStorage(): AuthCooldownStorage | null {
  try {
    // `globalThis` also covers a runtime with no `window` (SSR); private-mode
    // Safari and some embedded webviews throw on access rather than returning
    // null, so this is a try/catch and not a feature check.
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * The active deadline, or 0 when there is none.
 *
 * An expired, malformed or implausibly distant value is removed rather than
 * merely ignored: leaving it would make the next read repeat the same work and
 * would keep a corrupt entry alive indefinitely. The removal is compare-and-
 * delete where the deadline is known, so a concurrent write wins.
 */
export function readAuthCooldown(
  now: number = Date.now(),
  storage: AuthCooldownStorage | null = getLocalStorage()
): number {
  if (!storage) return 0;
  try {
    const raw = storage.getItem(AUTH_COOLDOWN_STORAGE_KEY);
    if (raw === null) return 0;
    const until = Number(raw);
    if (!Number.isFinite(until) || until <= now || until - now > AUTH_COOLDOWN_MAX_MS) {
      clearAuthCooldown(Number.isFinite(until) ? until : undefined, storage);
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
    clearAuthCooldown(undefined, storage);
    return;
  }
  try {
    storage.setItem(AUTH_COOLDOWN_STORAGE_KEY, String(until));
  } catch {
    // A full or disabled storage must not break sign-in. The server still
    // enforces the real limit; this guard is only an optimization.
  }
}

/**
 * Remove the deadline. When `expectedUntil` is supplied, remove it only if it
 * is still the current value: an older tab's timer must not erase a newer
 * deadline written by another tab.
 */
export function clearAuthCooldown(
  expectedUntil?: number,
  storage: AuthCooldownStorage | null = getLocalStorage()
): void {
  if (!storage) return;
  try {
    if (expectedUntil !== undefined) {
      const raw = storage.getItem(AUTH_COOLDOWN_STORAGE_KEY);
      if (raw === null || Number(raw) !== expectedUntil) return;
    }
    storage.removeItem(AUTH_COOLDOWN_STORAGE_KEY);
  } catch {
    // Nothing useful to do; the entry is disposable.
  }
}
