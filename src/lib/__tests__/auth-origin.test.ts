// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { authRedirectOrigin } from '@/lib/auth-origin';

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

  it('returns a value it cannot parse unchanged', () => {
    expect(authRedirectOrigin('not an origin')).toBe('not an origin');
  });
});
