// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createTtlCache } from '@/lib/ttl-cache';

describe('createTtlCache', () => {
  it('loads once and serves the cached value inside the window', async () => {
    let clock = 1_000;
    const load = vi.fn(async () => 'first');
    const cache = createTtlCache(load, 20_000, () => clock);

    expect(await cache.get()).toBe('first');
    clock += 19_999;
    expect(await cache.get()).toBe('first');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('reloads once the window has passed', async () => {
    let clock = 0;
    let n = 0;
    const cache = createTtlCache(
      async () => {
        n += 1;
        return n;
      },
      1_000,
      () => clock
    );

    expect(await cache.get()).toBe(1);
    clock = 1_000;
    expect(await cache.get()).toBe(2);
  });

  it('shares one in-flight load between concurrent callers', async () => {
    let release: (value: string) => void = () => {};
    const load = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          release = resolve;
        })
    );
    const cache = createTtlCache(load, 1_000, () => 0);

    const a = cache.get();
    const b = cache.get();
    release('shared');

    expect(await Promise.all([a, b])).toEqual(['shared', 'shared']);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('does not cache a rejection', async () => {
    let attempts = 0;
    const cache = createTtlCache(
      async () => {
        attempts += 1;
        if (attempts === 1) throw new Error('unreachable');
        return 'recovered';
      },
      60_000,
      () => 0
    );

    await expect(cache.get()).rejects.toThrow('unreachable');
    expect(await cache.get()).toBe('recovered');
    expect(attempts).toBe(2);
  });

  it('clear() forces the next call to load again', async () => {
    let n = 0;
    const cache = createTtlCache(
      async () => {
        n += 1;
        return n;
      },
      60_000,
      () => 0
    );

    expect(await cache.get()).toBe(1);
    cache.clear();
    expect(await cache.get()).toBe(2);
  });
});
