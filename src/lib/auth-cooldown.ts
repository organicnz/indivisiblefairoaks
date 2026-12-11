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

import { EMAIL_COOLDOWN_MAX_MS } from '@/lib/auth-limits';

export const AUTH_COOLDOWN_STORAGE_KEY = 'ifo:auth-email-cooldown:v1';

/** Supabase clamps email cooldowns to an hour; anything longer is corrupt. */
export const AUTH_COOLDOWN_MAX_MS = EMAIL_COOLDOWN_MAX_MS;

export type AuthCooldownStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/**
 * The result of reading the mirror.
 *
 * `storageAvailable` is not the same question as `until === 0`: an absent
 * deadline on a working store is an ordinary state, while an unreadable store
 * is the one that leaves a pause only in memory. The hook needs that
 * distinction to keep a failed write from looking like an empty store on the
 * next tick.
 */
export type AuthCooldownRead = {
  until: number;
  storageAvailable: boolean;
};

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

/** Remove exactly the malformed value that was read, never a replacement. */
function clearAuthCooldownRaw(raw: string, storage: AuthCooldownStorage): void {
  try {
    if (storage.getItem(AUTH_COOLDOWN_STORAGE_KEY) === raw) {
      storage.removeItem(AUTH_COOLDOWN_STORAGE_KEY);
    }
  } catch {
    // The entry is disposable; a failed cleanup must not break sign-in.
  }
}

/**
 * Read the active deadline and whether the store could be read at all.
 *
 * An expired, malformed or implausibly distant value is removed rather than
 * merely ignored: leaving it would make the next read repeat the same work and
 * would keep a corrupt entry alive indefinitely. Removal is compare-and-delete
 * in both cases, so a concurrent valid write wins.
 */
export function readAuthCooldownState(
  now: number = Date.now(),
  storage: AuthCooldownStorage | null = getLocalStorage()
): AuthCooldownRead {
  if (!storage) return { until: 0, storageAvailable: false };
  try {
    const raw = storage.getItem(AUTH_COOLDOWN_STORAGE_KEY);
    if (raw === null) return { until: 0, storageAvailable: true };
    const until = Number(raw);
    if (!Number.isFinite(until) || until <= now || until - now > AUTH_COOLDOWN_MAX_MS) {
      if (Number.isFinite(until)) clearAuthCooldown(until, storage);
      else clearAuthCooldownRaw(raw, storage);
      return { until: 0, storageAvailable: true };
    }
    return { until, storageAvailable: true };
  } catch {
    return { until: 0, storageAvailable: false };
  }
}

/**
 * Store a deadline. An invalid, already-expired or out-of-range value is
 * ignored rather than allowed to erase a deadline another tab just stored.
 * A later active deadline written by another tab is preserved: a second tab
 * that receives a shorter server window must not shorten the first tab's
 * pause and let a reload skip it.
 *
 * @returns whether the deadline was persisted. A false result lets the form
 * keep the pause in memory when storage is full or disabled.
 */
export function writeAuthCooldown(
  until: number,
  now: number = Date.now(),
  storage: AuthCooldownStorage | null = getLocalStorage()
): boolean {
  if (!storage) return false;
  if (!Number.isFinite(until) || until <= now || until - now > AUTH_COOLDOWN_MAX_MS) {
    return false;
  }
  try {
    const existing = Number(storage.getItem(AUTH_COOLDOWN_STORAGE_KEY));
    if (Number.isFinite(existing) && existing > until && existing > now) return true;
    storage.setItem(AUTH_COOLDOWN_STORAGE_KEY, String(until));
    return true;
  } catch {
    // A full or disabled storage must not break sign-in. The caller keeps the
    // pause in memory; the server still enforces the real limit.
    return false;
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
