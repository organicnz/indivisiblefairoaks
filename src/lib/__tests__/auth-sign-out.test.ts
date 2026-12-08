// @vitest-environment node
import { createClient } from '@supabase/supabase-js';
import { describe, expect, it, vi } from 'vitest';
import { signOutWithLocalFallback } from '@/lib/auth-sign-out';

function client(
  signOut: ReturnType<typeof vi.fn>,
  session: unknown = { access_token: 'still-here' }
) {
  return {
    auth: {
      signOut,
      getSession: vi.fn().mockResolvedValue({ data: { session } }),
    },
  } as unknown as Parameters<typeof signOutWithLocalFallback>[0];
}

describe('signOutWithLocalFallback', () => {
  it('does not touch the local session when the server sign-out succeeds', async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });

    await expect(signOutWithLocalFallback(client(signOut))).resolves.toEqual({
      ok: true,
      usedLocalFallback: false,
    });
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(signOut).toHaveBeenCalledWith();
  });

  it('clears the local session when GoTrue reports a transport error', async () => {
    const signOut = vi
      .fn()
      .mockResolvedValueOnce({ error: { message: 'network unavailable' } })
      .mockResolvedValueOnce({ error: null });

    await expect(signOutWithLocalFallback(client(signOut))).resolves.toEqual({
      ok: true,
      usedLocalFallback: true,
    });
    expect(signOut).toHaveBeenNthCalledWith(2, { scope: 'local' });
  });

  it('still clears the local session when the first call throws', async () => {
    const signOut = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ error: null });

    await expect(signOutWithLocalFallback(client(signOut))).resolves.toEqual({
      ok: true,
      usedLocalFallback: true,
    });
  });

  it('succeeds when local removes the session but returns a network error', async () => {
    const signOut = vi
      .fn()
      .mockResolvedValueOnce({ error: { message: 'server down' } })
      .mockResolvedValueOnce({ error: { message: 'fetch failed' } });

    await expect(signOutWithLocalFallback(client(signOut, null))).resolves.toEqual({
      ok: true,
      usedLocalFallback: true,
    });
  });

  it('succeeds when the local call throws after clearing the session', async () => {
    const signOut = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('network'));

    await expect(signOutWithLocalFallback(client(signOut, null))).resolves.toEqual({
      ok: true,
      usedLocalFallback: true,
    });
  });

  it('reports the local failure when the session is still present', async () => {
    const signOut = vi
      .fn()
      .mockResolvedValueOnce({ error: { message: 'server down' } })
      .mockResolvedValueOnce({ error: { message: 'storage blocked' } });

    await expect(signOutWithLocalFallback(client(signOut))).resolves.toEqual({
      ok: false,
      error: 'storage blocked',
    });
  });

  it('reports the remote failure when the local fallback throws', async () => {
    const signOut = vi
      .fn()
      .mockResolvedValueOnce({ error: { message: 'server down' } })
      .mockRejectedValueOnce(new Error('storage blocked'));

    await expect(signOutWithLocalFallback(client(signOut))).resolves.toEqual({
      ok: false,
      error: 'server down',
    });
  });

  it('has a usable message when neither call supplies one', async () => {
    const signOut = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new Error('offline'));

    await expect(signOutWithLocalFallback(client(signOut))).resolves.toEqual({
      ok: false,
      error: 'Could not reach the sign-out service.',
    });
  });

  it('falls back when the global sign-out never settles', async () => {
    vi.useFakeTimers();
    try {
      const signOut = vi
        .fn()
        .mockReturnValueOnce(new Promise(() => {}))
        .mockResolvedValueOnce({ error: null });

      const settled = signOutWithLocalFallback(client(signOut));
      await vi.advanceTimersByTimeAsync(8_000);

      await expect(settled).resolves.toEqual({ ok: true, usedLocalFallback: true });
      expect(signOut).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not hang when the post-local session read never settles', async () => {
    vi.useFakeTimers();
    try {
      const signOut = vi
        .fn()
        .mockResolvedValueOnce({ error: { message: 'server down' } })
        .mockResolvedValueOnce({ error: { message: 'storage blocked' } });
      const getSession = vi.fn().mockReturnValue(new Promise(() => {}));
      const hanging = {
        auth: { signOut, getSession },
      } as unknown as Parameters<typeof signOutWithLocalFallback>[0];

      const settled = signOutWithLocalFallback(hanging);
      await vi.advanceTimersByTimeAsync(8_000);

      await expect(settled).resolves.toEqual({
        ok: false,
        error: 'storage blocked',
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('treats an offline real auth client as signed out locally', async () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    };
    const key = 'sb-project-auth-token';
    const now = Math.floor(Date.now() / 1000);
    store.set(
      key,
      JSON.stringify({
        access_token: 'header.payload.signature',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: now + 3600,
        refresh_token: 'refresh-token',
        user: {
          id: 'user-1',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'volunteer@example.com',
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: {},
          identities: [],
          created_at: new Date(0).toISOString(),
          updated_at: new Date(0).toISOString(),
        },
      })
    );

    const client = createClient('https://project.supabase.co', 'publishable-key', {
      auth: {
        storage,
        persistSession: true,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
      global: {
        fetch: vi.fn(async () => {
          throw new TypeError('fetch failed');
        }) as unknown as typeof fetch,
      },
    });

    await expect(client.auth.getSession()).resolves.toMatchObject({
      data: { session: { access_token: 'header.payload.signature' } },
    });
    await expect(signOutWithLocalFallback(client)).resolves.toEqual({
      ok: true,
      usedLocalFallback: true,
    });
    await expect(client.auth.getSession()).resolves.toMatchObject({ data: { session: null } });
    expect(store.has(key)).toBe(false);
  });
});
