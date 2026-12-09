// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { authCallbackUrl, authRedirectOrigin } from '@/lib/auth-origin';

describe('authRedirectOrigin', () => {
  it('leaves a real host alone', () => {
    expect(authRedirectOrigin('https://indivisiblefairoaks.org')).toBe(
      'https://indivisiblefairoaks.org'
    );
    expect(authRedirectOrigin('http://localhost:3031')).toBe('http://localhost:3031');
    expect(authRedirectOrigin('http://127.0.0.1:3031')).toBe('http://127.0.0.1:3031');
    expect(authRedirectOrigin('https://test.indivisiblefairoaks.org')).toBe(
      'https://test.indivisiblefairoaks.org'
    );
  });

  it('maps the IPv4 wildcard to localhost and keeps the port', () => {
    expect(authRedirectOrigin('http://0.0.0.0:3031')).toBe('http://localhost:3031');
  });

  it('maps the IPv6 wildcard to localhost and keeps the port', () => {
    expect(authRedirectOrigin('http://[::]:3031')).toBe('http://localhost:3031');
    expect(authRedirectOrigin('http://[::1]:3031')).toBe('http://[::1]:3031');
  });

  it('keeps the scheme', () => {
    expect(authRedirectOrigin('https://0.0.0.0:8443')).toBe('https://localhost:8443');
  });

  it('prefers the configured public origin over localhost', () => {
    expect(authRedirectOrigin('http://0.0.0.0:3031', 'https://test.example.org')).toBe(
      'https://test.example.org'
    );
  });

  it('ignores a configured origin that is itself a wildcard or invalid', () => {
    expect(authRedirectOrigin('http://0.0.0.0:3031', 'http://0.0.0.0:9000')).toBe(
      'http://localhost:3031'
    );
    expect(authRedirectOrigin('http://0.0.0.0:3031', 'not a url')).toBe('http://localhost:3031');
  });

  it('does not use the configured origin on a real host', () => {
    expect(authRedirectOrigin('https://test.example.org', 'https://other.example.org')).toBe(
      'https://test.example.org'
    );
  });

  it('normalizes a configured origin to its bare origin', () => {
    // Credentials, a port, a path and a query must not leak into the redirect
    // target. `URL.origin` is the normalization; this pins it.
    expect(
      authRedirectOrigin(
        'http://0.0.0.0:3031',
        'https://organizer:secret@test.example.org:8443/some/path?next=%2Fadmin#frag'
      )
    ).toBe('https://test.example.org:8443');
  });

  it('returns a value it cannot parse unchanged', () => {
    expect(authRedirectOrigin('not an origin')).toBe('not an origin');
  });
});

describe('authCallbackUrl', () => {
  it('builds the callback from the configured site, not the browser host', () => {
    expect(authCallbackUrl('http://0.0.0.0:3031', 'https://test.example.org')).toBe(
      'https://test.example.org/auth/callback'
    );
  });

  it('encodes a safe next path and keeps it on the configured site', () => {
    expect(
      authCallbackUrl('http://0.0.0.0:3031', 'https://test.example.org', '/admin?tab=news')
    ).toBe('https://test.example.org/auth/callback?next=%2Fadmin%3Ftab%3Dnews');
  });

  it('keeps the browser origin on a real host', () => {
    expect(
      authCallbackUrl('https://test.example.org', 'https://other.example.org', '/account')
    ).toBe('https://test.example.org/auth/callback?next=%2Faccount');
  });

  it('omits the query when there is no next path', () => {
    expect(authCallbackUrl('http://localhost:3031', undefined, null)).toBe(
      'http://localhost:3031/auth/callback'
    );
  });
});
