// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

const createServerClient = vi.hoisted(() => vi.fn());

vi.mock('@/lib/supabase-server', () => ({ createServerClient }));

const { POST } = await import('../../app/api/auth/logout/route');

function request() {
  return new Request('https://indivisiblefairoaks.org/api/auth/logout', { method: 'POST' });
}

beforeEach(() => {
  createServerClient.mockReset();
});

describe('POST /api/auth/logout', () => {
  it('redirects home after the session is gone', async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    createServerClient.mockResolvedValue({ auth: { signOut } });

    const response = await POST(request());

    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('https://indivisiblefairoaks.org/');
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('does not claim success when the session could not be cleared', async () => {
    const signOut = vi
      .fn()
      .mockResolvedValueOnce({ error: { message: 'server down' } })
      .mockResolvedValueOnce({ error: { message: 'storage blocked' } });
    const getSession = vi.fn().mockResolvedValue({
      data: { session: { access_token: 'still-here' } },
    });
    createServerClient.mockResolvedValue({ auth: { signOut, getSession } });

    const response = await POST(request());

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: 'Could not sign out. Check your connection and try again.',
    });
    expect(response.headers.get('location')).toBeNull();
  });
});
