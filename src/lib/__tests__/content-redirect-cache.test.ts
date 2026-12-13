// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { createContentRedirectLookup } from '@/lib/content-redirect-cache';

describe('the redirect lookup cache', () => {
  it('answers a repeat within its short TTL from one read', async () => {
    const read = vi.fn().mockResolvedValue({ ok: true, destination: 'new-plan' });
    const lookup = createContentRedirectLookup({ read, now: () => 1_000, ttlMs: 2_000 });

    await expect(lookup('old-plan')).resolves.toBe('new-plan');
    await expect(lookup('old-plan')).resolves.toBe('new-plan');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('re-reads after the TTL, because a rename can land in that window', async () => {
    let clock = 1_000;
    const read = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, destination: null })
      .mockResolvedValueOnce({ ok: true, destination: 'new-plan' });
    const lookup = createContentRedirectLookup({ read, now: () => clock, ttlMs: 2_000 });

    await expect(lookup('old-plan')).resolves.toBeNull();
    clock = 3_001;
    await expect(lookup('old-plan')).resolves.toBe('new-plan');
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('does not cache a failed read', async () => {
    const read = vi.fn().mockResolvedValue({ ok: false });
    const lookup = createContentRedirectLookup({ read, now: () => 1_000 });

    await expect(lookup('old-plan')).resolves.toBeNull();
    await expect(lookup('old-plan')).resolves.toBeNull();
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('evicts one entry when the instance cache is full', async () => {
    const read = vi.fn().mockResolvedValue({ ok: true, destination: null });
    const lookup = createContentRedirectLookup({
      read,
      now: () => 1_000,
      maxSize: 2,
    });

    await lookup('one');
    await lookup('two');
    await lookup('three');
    await lookup('one');
    expect(read).toHaveBeenCalledTimes(4);
  });
});
