// @vitest-environment jsdom-same-realm
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTH_COOLDOWN_MAX_MS,
  AUTH_COOLDOWN_STORAGE_KEY,
  type AuthCooldownStorage,
  clearAuthCooldown,
  readAuthCooldown,
  writeAuthCooldown,
} from '@/lib/auth-cooldown';

const NOW = 1_800_000_000_000;

describe('auth email cooldown storage', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('round-trips an absolute deadline', () => {
    writeAuthCooldown(NOW + 60_000, NOW);
    expect(readAuthCooldown(NOW + 1_000)).toBe(NOW + 60_000);
  });

  it('expires at the deadline and removes the entry', () => {
    writeAuthCooldown(NOW + 1_000, NOW);
    expect(readAuthCooldown(NOW + 1_000)).toBe(0);
    expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();
  });

  it('clears an expired or implausibly distant value on read', () => {
    window.localStorage.setItem(AUTH_COOLDOWN_STORAGE_KEY, String(NOW + AUTH_COOLDOWN_MAX_MS + 1));
    expect(readAuthCooldown(NOW)).toBe(0);
    expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();

    window.localStorage.setItem(AUTH_COOLDOWN_STORAGE_KEY, '0');
    expect(readAuthCooldown(NOW)).toBe(0);
    expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();
  });

  it('treats empty and malformed values as absent and removes them', () => {
    for (const raw of ['', 'not a number', 'NaN', 'Infinity', '-1']) {
      window.localStorage.setItem(AUTH_COOLDOWN_STORAGE_KEY, raw);
      expect(readAuthCooldown(NOW)).toBe(0);
      expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();
    }
  });

  it('does not let an older timer erase a newer deadline', () => {
    writeAuthCooldown(NOW + 2_000, NOW);
    writeAuthCooldown(NOW + 60_000, NOW);

    // The 2-second timer fires after another tab has written the 60-second
    // deadline. Compare-and-delete must leave the newer value alone.
    clearAuthCooldown(NOW + 2_000);
    expect(readAuthCooldown(NOW)).toBe(NOW + 60_000);

    clearAuthCooldown(NOW + 60_000);
    expect(readAuthCooldown(NOW)).toBe(0);
  });

  it('does nothing when there is no deadline to clear', () => {
    expect(() => clearAuthCooldown(NOW)).not.toThrow();
    expect(readAuthCooldown(NOW)).toBe(0);
  });

  it('clears an expired deadline on write instead of persisting it', () => {
    writeAuthCooldown(NOW, NOW);
    expect(window.localStorage.getItem(AUTH_COOLDOWN_STORAGE_KEY)).toBeNull();
  });

  it('clears the entry on request', () => {
    writeAuthCooldown(NOW + 60_000, NOW);
    clearAuthCooldown();
    expect(readAuthCooldown(NOW)).toBe(0);
  });

  it('treats a missing storage as absent', () => {
    expect(readAuthCooldown(NOW, null)).toBe(0);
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
      expect(readAuthCooldown(NOW)).toBe(0);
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
      expect(readAuthCooldown(NOW)).toBe(0);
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

    expect(readAuthCooldown(NOW, failing)).toBe(0);
    expect(() => writeAuthCooldown(NOW + 60_000, NOW, failing)).not.toThrow();
    expect(() => clearAuthCooldown(undefined, failing)).not.toThrow();
  });
});
