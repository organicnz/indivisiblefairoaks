// @vitest-environment jsdom-same-realm
import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTH_COOLDOWN_MAX_MS,
  type AuthCooldownStorage,
  clearAuthCooldown,
  readAuthCooldown,
  writeAuthCooldown,
} from '@/lib/auth-cooldown';

const NOW = 1_800_000_000_000;
const STORAGE_KEY = 'ifo:auth-email-cooldown:v1';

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
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('clears an expired or implausibly distant value on read', () => {
    window.localStorage.setItem(STORAGE_KEY, String(NOW + AUTH_COOLDOWN_MAX_MS + 1));
    expect(readAuthCooldown(NOW)).toBe(0);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();

    window.localStorage.setItem(STORAGE_KEY, '0');
    expect(readAuthCooldown(NOW)).toBe(0);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('ignores malformed values instead of throwing', () => {
    for (const raw of ['not a number', 'NaN', 'Infinity', '-1']) {
      window.localStorage.setItem(STORAGE_KEY, raw);
      expect(readAuthCooldown(NOW)).toBe(0);
    }
  });

  it('clears an expired deadline on write instead of persisting it', () => {
    writeAuthCooldown(NOW, NOW);
    expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('clears the entry on request', () => {
    writeAuthCooldown(NOW + 60_000, NOW);
    clearAuthCooldown();
    expect(readAuthCooldown(NOW)).toBe(0);
  });

  it('treats unreadable storage as absent and never throws', () => {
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
    expect(() => clearAuthCooldown(failing)).not.toThrow();
  });
});
