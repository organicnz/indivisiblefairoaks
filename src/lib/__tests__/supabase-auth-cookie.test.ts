// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { parseSupabaseAuthSession } from '@/lib/supabase-auth-cookie';

/**
 * The cookie reader is the difference between "a cookie with the right name
 * exists" and "the browser can actually use the session". These cases pin the
 * difference: a missing chunk is the same failure as no cookie at all.
 */

const SESSION = {
  access_token: 'test-access-token',
  refresh_token: 'test-refresh-token',
  expires_at: 9_999_999_999,
};

function encode(session: unknown): string {
  const json = JSON.stringify(session);
  const base64 = btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `base64-${base64}`;
}

function chunked(session: unknown): { name: string; value: string }[] {
  const encoded = encode(session);
  const middle = Math.floor(encoded.length / 2);
  return [
    { name: 'sb-test-auth-token.0', value: encoded.slice(0, middle) },
    { name: 'sb-test-auth-token.1', value: encoded.slice(middle) },
  ];
}

describe('parseSupabaseAuthSession', () => {
  it('accepts a complete single cookie', () => {
    expect(
      parseSupabaseAuthSession([{ name: 'sb-test-auth-token', value: encode(SESSION) }])
    ).toEqual(SESSION);
  });

  it('accepts a complete chunked cookie', () => {
    expect(parseSupabaseAuthSession(chunked(SESSION))).toEqual(SESSION);
  });

  it('rejects a chunk set with a missing chunk', () => {
    const [first] = chunked(SESSION);
    expect(parseSupabaseAuthSession([first])).toBeNull();
  });

  it('rejects a chunk set that does not start at zero', () => {
    const [, second] = chunked(SESSION);
    expect(parseSupabaseAuthSession([second])).toBeNull();
  });

  it('rejects a value that is not JSON', () => {
    expect(
      parseSupabaseAuthSession([
        { name: 'sb-test-auth-token', value: `base64-${btoa('not json')}` },
      ])
    ).toBeNull();
  });

  it('rejects a session without both tokens', () => {
    expect(
      parseSupabaseAuthSession([
        { name: 'sb-test-auth-token', value: encode({ access_token: 'only-access' }) },
      ])
    ).toBeNull();
  });

  it('ignores unrelated cookies', () => {
    expect(
      parseSupabaseAuthSession([
        { name: 'theme', value: 'dark' },
        { name: 'sb-test-auth-token', value: encode(SESSION) },
      ])
    ).toEqual(SESSION);
  });
});
