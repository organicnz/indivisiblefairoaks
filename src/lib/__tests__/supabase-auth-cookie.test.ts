// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { hasAuthHash, isSupabaseAuthCookieName } from '@/lib/supabase-auth-cookie';

describe('isSupabaseAuthCookieName', () => {
  it('accepts a Supabase session cookie', () => {
    expect(isSupabaseAuthCookieName('sb-test-project-auth-token')).toBe(true);
  });

  it('accepts chunked Supabase session cookies', () => {
    expect(isSupabaseAuthCookieName('sb-test-project-auth-token.0')).toBe(true);
    expect(isSupabaseAuthCookieName('sb-test-project-auth-token.12')).toBe(true);
  });

  it('ignores unrelated auth cookies', () => {
    expect(isSupabaseAuthCookieName('sb-test-project-code-verifier')).toBe(false);
    expect(isSupabaseAuthCookieName('unrelated')).toBe(false);
  });
});

describe('hasAuthHash', () => {
  it('recognises an implicit magic-link result', () => {
    expect(
      hasAuthHash('#access_token=header.payload.signature&refresh_token=refresh&type=magiclink')
    ).toBe(true);
  });

  it('recognises a Supabase error result', () => {
    expect(hasAuthHash('#error=access_denied&error_code=otp_expired')).toBe(true);
  });

  it('ignores an ordinary page anchor', () => {
    expect(hasAuthHash('')).toBe(false);
    expect(hasAuthHash('#main-content')).toBe(false);
    expect(hasAuthHash('#access_token_note')).toBe(false);
  });
});
