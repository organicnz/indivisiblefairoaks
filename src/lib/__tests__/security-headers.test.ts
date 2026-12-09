// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { buildContentSecurityPolicy, buildSecurityHeaders } from '@/lib/security-headers';

const hosts = {
  supabaseHost: 'project.supabase.co',
  sentryHost: '',
  posthogHost: '',
};

function csp(isDev: boolean): string {
  return buildContentSecurityPolicy({ ...hosts, isDev });
}

describe('security headers', () => {
  it('keeps the dev server able to load its own assets and HMR socket', () => {
    const value = csp(true);
    // React/Turbopack dev needs eval, and Fast Refresh needs the ws socket.
    expect(value).toContain("'unsafe-eval'");
    expect(value).toContain('ws: wss:');
    // The plain-HTTP dev server must not rewrite its own assets to https.
    expect(value).not.toContain('upgrade-insecure-requests');
  });

  it('keeps production strict', () => {
    const value = csp(false);
    expect(value).toContain('upgrade-insecure-requests');
    expect(value).not.toContain("'unsafe-eval'");
    expect(value).not.toContain('ws:');
  });

  it('keeps the same non-CSP headers in both modes', () => {
    for (const isDev of [true, false]) {
      const keys = buildSecurityHeaders({ ...hosts, isDev }).map((header) => header.key);
      expect(keys).toEqual([
        'Content-Security-Policy',
        'Strict-Transport-Security',
        'X-Content-Type-Options',
        'X-Frame-Options',
        'Cross-Origin-Opener-Policy',
        'Referrer-Policy',
        'Permissions-Policy',
      ]);
    }
  });

  it('allows the configured Supabase host and first-party images', () => {
    for (const isDev of [true, false]) {
      const value = csp(isDev);
      expect(value).toContain('https://project.supabase.co');
      expect(value).toContain('https://indivisiblefairoaks.org');
      expect(value).toContain('https://test.indivisiblefairoaks.org');
      expect(value).toContain("frame-ancestors 'none'");
    }
  });
});
