'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AUTH_COOLDOWN_MAX_MS,
  AUTH_COOLDOWN_STORAGE_KEY,
  readAuthCooldownState,
  writeAuthCooldown,
} from '@/lib/auth-cooldown';
import { EMAIL_SEND_COOLDOWN_SECONDS } from '@/lib/auth-limits';

export type EmailCooldown = {
  /** Absolute epoch deadline; 0 when no pause is active. */
  until: number;
  /** Whether the last storage read or write could access the store. */
  storageAvailable: boolean;
  /** True when this tab's pause exists only in memory after a failed write. */
  memoryOnly: boolean;
  /** False during the first render, before storage has been consulted. */
  ready: boolean;
  /**
   * The one entry point for every email action. Omit `seconds` for the
   * standard post-send pause; pass the server's stated window for a 429.
   * Returns whether the deadline was persisted to storage.
   */
  start: (seconds?: number) => boolean;
};

/**
 * Own the client mirror of Supabase's email cooldown.
 *
 * The deadline is a single site-wide absolute timestamp. It is deliberately
 * not per address: storing an email in localStorage would leave PII on a
 * shared browser, and a conservative site-wide pause is the safer trade for a
 * limit measured in seconds.
 *
 * The hook owns persistence, the storage-event reconciliation, the one-second
 * check while a pause is active, and the in-memory fallback when the browser
 * refuses the write. `LoginForm` only reads the state and calls `start`.
 */
export function useEmailCooldown(): EmailCooldown {
  const [until, setUntil] = useState(0);
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [memoryOnly, setMemoryOnly] = useState(false);
  const [ready, setReady] = useState(false);

  // The state is for rendering; the ref is the synchronous value a storage
  // event or interval callback must compare against. Without it, two syncs in
  // the same tick would both read the previous render's deadline.
  const untilRef = useRef(0);
  const memoryOnlyRef = useRef(false);

  const sync = useCallback(() => {
    const state = readAuthCooldownState();
    const now = Date.now();
    const current = untilRef.current;
    let next = state.until;

    if (!state.storageAvailable) {
      // A failed read must not look like an absent deadline. Keep a live pause
      // in memory until the store can be read again.
      if (current > now) next = current;
    } else if (memoryOnlyRef.current) {
      if (state.until >= current && state.until > now) {
        // Another tab persisted this pause (or a later one). The fallback is
        // no longer memory-only, so stop claiming that it is.
        memoryOnlyRef.current = false;
      } else if (current > now) {
        // A failed write leaves the pause only in memory. Keep it until its
        // deadline, and still accept a later deadline another tab persisted.
        next = Math.max(state.until, current);
      } else {
        memoryOnlyRef.current = false;
      }
    }

    if (next !== current) {
      untilRef.current = next;
      setUntil(next);
    }
    setStorageAvailable(state.storageAvailable);
    setMemoryOnly(memoryOnlyRef.current);
  }, []);

  useEffect(() => {
    sync();
    setReady(true);
  }, [sync]);

  // A tab that was already open when another tab stored a deadline does not
  // receive the writer's state update; the storage event is how it learns.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // `clear()` reports a null key, so it must also reconcile.
      if (event.key !== null && event.key !== AUTH_COOLDOWN_STORAGE_KEY) return;
      sync();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [sync]);

  // Re-read storage while a deadline is active. A newer deadline may have
  // landed while this tab slept, and an interval also survives a wall-clock
  // jump that would leave a one-shot timeout stranded. `sync` bails when the
  // deadline is unchanged, so this does not re-render every second.
  useEffect(() => {
    if (until === 0) return;
    sync();
    const timer = window.setInterval(sync, 1000);
    return () => window.clearInterval(timer);
  }, [until, sync]);

  const start = useCallback((seconds: number = EMAIL_SEND_COOLDOWN_SECONDS): boolean => {
    const requested =
      Number.isFinite(seconds) && seconds > 0 ? seconds : EMAIL_SEND_COOLDOWN_SECONDS;
    const safeSeconds = Math.min(AUTH_COOLDOWN_MAX_MS / 1000, Math.max(1, Math.floor(requested)));
    const next = Date.now() + safeSeconds * 1000;
    const persisted = writeAuthCooldown(next);
    // `writeAuthCooldown` keeps a later active deadline another tab stored, so
    // the component must show that effective deadline rather than its own
    // shorter one. A failed write leaves the pause in memory at `next`.
    const stored = readAuthCooldownState();
    const effective = stored.storageAvailable ? Math.max(stored.until, next) : next;
    memoryOnlyRef.current = !persisted;
    untilRef.current = effective;
    setUntil(effective);
    setStorageAvailable(persisted);
    setMemoryOnly(!persisted);
    return persisted;
  }, []);

  return { until, storageAvailable, memoryOnly, ready, start };
}
