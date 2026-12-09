// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { devLoginRedirectUrl } from '@/lib/wildcard-redirect';

describe('devLoginRedirectUrl', () => {
  it('uses the configured site URL instead of a hardcoded host', () => {
    expect(devLoginRedirectUrl('0.0.0.0:3031', 'http://localhost:3031')).toBe(
      'http://localhost:3031/login'
    );
    expect(devLoginRedirectUrl('0.0.0.0:3031', 'http://localhost:9999')).toBe(
      'http://localhost:9999/login'
    );
  });

  it('falls back to localhost only when no site URL is configured', () => {
    expect(devLoginRedirectUrl('0.0.0.0:3031')).toBe('http://localhost:3031/login');
  });

  it('keeps a safe next path on the redirect', () => {
    expect(devLoginRedirectUrl('0.0.0.0:3031', 'http://localhost:3031', '/admin?tab=news')).toBe(
      'http://localhost:3031/login?next=%2Fadmin%3Ftab%3Dnews'
    );
  });

  it('moves an IPv6 wildcard document', () => {
    expect(devLoginRedirectUrl('[::]:3031', 'http://localhost:3031')).toBe(
      'http://localhost:3031/login'
    );
    expect(devLoginRedirectUrl('[::1]:3031', 'http://localhost:3031')).toBeNull();
  });

  it('leaves a real host alone', () => {
    expect(devLoginRedirectUrl('localhost:3031', 'http://localhost:3031')).toBeNull();
    expect(devLoginRedirectUrl('192.168.1.10:3031', 'http://localhost:3031')).toBeNull();
  });

  it('returns null without a host', () => {
    expect(devLoginRedirectUrl(null, 'http://localhost:3031')).toBeNull();
  });
});
