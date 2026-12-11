// @vitest-environment jsdom-same-realm
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTH_COOLDOWN_MAX_MS,
  AUTH_COOLDOWN_STORAGE_KEY,
  type AuthCooldownStorage,
  clearAuthCooldown,
  readAuthCooldownState,
  writeAuthCooldown,
} from '@/lib/auth-cooldown';

const NOW = 1_800_000_000_000;

describe('auth email cooldown storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('round-trips an absolute deadline', () => {
    writeAuthCooldown(NOW + 60_000, NOW);
    expect(readAuthCooldownState(NOW + 1_000).until).toBe(NOW + 60_000);
  });

  it('distinguishes an absent deadline from an unavailable store', () => {
    expect(readAuthCooldownState(NOW)).toEqual({ until: 0, storageAvailable: true });

    writeAuthCooldown(NOW + 60_000, NOW);
    expect(readAuthCooldownState(NOW)).toEqual({
      until: NOW + 60_000,
      storageAvailable: true,
    });

    const unreadable: AuthCooldownStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {},
      removeItem() {},
    };
    expect(readAuthCooldownState(NOW, unreadable)).toEqual({
      until: 0,
      storageAvailable: false,
    });
    expect(readAuthCooldownState(NOW, null)).toEqual({ until: 0, storageAvailable: false });
  });

  it('reports a working store as available when the value is malformed', () => {
    window.localStorage.setItem(AUTH_COOLDOWN_STORAGE_KEY, 'not a number');
    expect(readAuthCooldownState(NOW)).toEqual({ until: 0, storageAvailable: true });
    expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();
  });

  it('expires at the deadline and removes the entry', () => {
    writeAuthCooldown(NOW + 1_000, NOW);
    expect(readAuthCooldownState(NOW + 1_000).until).toBe(0);
    expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();
  });

  it('clears an expired or implausibly distant value on read', () => {
    window.localStorage.setItem(AUTH_COOLDOWN_STORAGE_KEY, String(NOW + AUTH_COOLDOWN_MAX_MS + 1));
    expect(readAuthCooldownState(NOW).until).toBe(0);
    expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();

    window.localStorage.setItem(AUTH_COOLDOWN_STORAGE_KEY, '0');
    expect(readAuthCooldownState(NOW).until).toBe(0);
    expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();
  });

  it('treats empty and malformed values as absent and removes them', () => {
    for (const raw of ['', 'not a number', 'NaN', 'Infinity', '-1']) {
      window.localStorage.setItem(AUTH_COOLDOWN_STORAGE_KEY, raw);
      expect(readAuthCooldownState(NOW).until).toBe(0);
      expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();
    }
  });

  it('does not remove a newer value while clearing malformed data', () => {
    const key = AUTH_COOLDOWN_STORAGE_KEY;
    const store = new Map<string, string>([[key, String(NOW + 60_000)]]);
    let reads = 0;
    const racing: AuthCooldownStorage = {
      getItem(name) {
        reads += 1;
        // The first read sees malformed data; the compare inside the cleanup
        // sees a valid deadline another tab wrote.
        return reads === 1 ? 'not a number' : (store.get(name) ?? null);
      },
      setItem(name, value) {
        store.set(name, value);
      },
      removeItem(name) {
        store.delete(name);
      },
    };

    expect(readAuthCooldownState(NOW, racing).until).toBe(0);
    expect(store.get(key)).toBe(String(NOW + 60_000));
  });

  it('does not let an older timer erase a newer deadline', () => {
    writeAuthCooldown(NOW + 2_000, NOW);
    writeAuthCooldown(NOW + 60_000, NOW);

    // The 2-second timer fires after another tab has written the 60-second
    // deadline. Compare-and-delete must leave the newer value alone.
    clearAuthCooldown(NOW + 2_000);
    expect(readAuthCooldownState(NOW).until).toBe(NOW + 60_000);

    clearAuthCooldown(NOW + 60_000);
    expect(readAuthCooldownState(NOW).until).toBe(0);
  });

  it('does not replace a later active deadline with a shorter one', () => {
    writeAuthCooldown(NOW + 60_000, NOW);

    // A second tab receives a shorter server window one second later. Keeping
    // the later deadline is what stops a reload from skipping the first tab's
    // still-active pause.
    expect(writeAuthCooldown(NOW + 3_000, NOW + 1_000)).toBe(true);
    expect(readAuthCooldownState(NOW + 1_000).until).toBe(NOW + 60_000);

    // Once the stored deadline has expired, a fresh one is allowed.
    expect(writeAuthCooldown(NOW + 90_000, NOW + 61_000)).toBe(true);
    expect(readAuthCooldownState(NOW + 61_000).until).toBe(NOW + 90_000);
  });

  it('does nothing when there is no deadline to clear', () => {
    expect(() => clearAuthCooldown(NOW)).not.toThrow();
    expect(readAuthCooldownState(NOW).until).toBe(0);
  });

  it('ignores an invalid write and does not erase a valid deadline', () => {
    writeAuthCooldown(NOW, NOW);
    expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();

    writeAuthCooldown(NOW + 60_000, NOW);
    writeAuthCooldown(NOW - 1, NOW);
    expect(readAuthCooldownState(NOW).until).toBe(NOW + 60_000);
  });

  it('reports whether a deadline was persisted', () => {
    expect(writeAuthCooldown(NOW + 60_000, NOW)).toBe(true);

    const failing: AuthCooldownStorage = {
      getItem() {
        return null;
      },
      setItem() {
        throw new Error('QuotaExceededError');
      },
      removeItem() {},
    };
    expect(writeAuthCooldown(NOW + 60_000, NOW, failing)).toBe(false);
  });

  it('clears the entry on request', () => {
    writeAuthCooldown(NOW + 60_000, NOW);
    clearAuthCooldown();
    expect(readAuthCooldownState(NOW).until).toBe(0);
  });

  it('treats a missing storage as absent', () => {
    expect(readAuthCooldownState(NOW, null).until).toBe(0);
    expect(() => writeAuthCooldown(NOW + 60_000, NOW, null)).not.toThrow();
    expect(() => clearAuthCooldown(undefined, null)).not.toThrow();
  });

  it('treats an absent or unreadable localStorage property as absent', () => {
    const own = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: undefined,
    });
    try {
      expect(readAuthCooldownState(NOW).until).toBe(0);
      expect(() => writeAuthCooldown(NOW + 60_000, NOW)).not.toThrow();
      expect(() => clearAuthCooldown()).not.toThrow();
    } finally {
      if (own) Object.defineProperty(globalThis, 'localStorage', own);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    }

    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError');
      },
    });
    try {
      expect(readAuthCooldownState(NOW).until).toBe(0);
      expect(() => writeAuthCooldown(NOW + 60_000, NOW)).not.toThrow();
      expect(() => clearAuthCooldown()).not.toThrow();
    } finally {
      if (own) Object.defineProperty(globalThis, 'localStorage', own);
      else Reflect.deleteProperty(globalThis, 'localStorage');
    }
  });

  it('treats unreadable storage methods as absent and never throws', () => {
    const failing: AuthCooldownStorage = {
      getItem() {
        throw new Error('SecurityError');
      },
      setItem() {
        throw new Error('SecurityError');
      },
      removeItem() {
        throw new Error('SecurityError');
      },
    };

    expect(readAuthCooldownState(NOW, failing).until).toBe(0);
    expect(() => writeAuthCooldown(NOW + 60_000, NOW, failing)).not.toThrow();
    expect(() => clearAuthCooldown(undefined, failing)).not.toThrow();
  });
});
