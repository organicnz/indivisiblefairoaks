// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { discoverNewsFeeds } from '../../../supabase/functions/_shared/ice-scan-discovery';

describe('ice scan feed budget', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('performs no feed request when the discovery deadline has no start window left', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const result = await discoverNewsFeeds({}, Date.now() + 1_000);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.candidates).toEqual([]);
    expect(result.errors).toEqual([]);
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.warnings.every((warning) => warning.includes('discovery deadline'))).toBe(true);
  });

  it('refuses to start a feed with less than its full request window', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const result = await discoverNewsFeeds({}, Date.now() + 13_000);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.candidates).toEqual([]);
    expect(result.warnings.length).toBeGreaterThan(0);
  });
});
