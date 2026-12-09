// @vitest-environment node
import { describe, expect, it } from 'vitest';
import LoginPage from '@/app/login/page';
import { authCallbackUrl } from '@/lib/auth-origin';
import { describeLoginErrorCode } from '@/lib/login-error-copy';
import { getSafeNextPath } from '@/lib/safe-redirect';

describe('Login Page & Auth Experience', () => {
  it('exports LoginPage as a valid React component wrapped in Suspense', () => {
    expect(LoginPage).toBeDefined();
    expect(typeof LoginPage).toBe('function');
  });

  describe('Redirect URL & Safe Next computation', () => {
    function buildCallbackUrl(origin: string, next: string | null): string {
      // Call the real helper, not a copy of its string shape. A second
      // implementation here would keep passing if the page stopped using it.
      return authCallbackUrl(origin, undefined, getSafeNextPath(next));
    }

    it('preserves valid internal paths for admin portal and CRM', () => {
      expect(getSafeNextPath('/admin')).toBe('/admin');
      expect(getSafeNextPath('/admin/crm')).toBe('/admin/crm');
      expect(getSafeNextPath('/admin/crm/broadcasts')).toBe('/admin/crm/broadcasts');
      expect(getSafeNextPath('/account')).toBe('/account');
    });

    it('rejects protocol-relative and external URLs to prevent open-redirect attacks', () => {
      expect(getSafeNextPath('//attacker.com')).toBeNull();
      expect(getSafeNextPath('https://evil.com')).toBeNull();
      expect(getSafeNextPath('javascript:alert(1)')).toBeNull();
      expect(getSafeNextPath('')).toBeNull();
      expect(getSafeNextPath(null)).toBeNull();
    });

    it('builds proper emailRedirectTo for magic link dispatch', () => {
      const origin = 'https://indivisiblefairoaks.org';

      expect(buildCallbackUrl(origin, '/admin/crm')).toBe(
        'https://indivisiblefairoaks.org/auth/callback?next=%2Fadmin%2Fcrm'
      );

      expect(buildCallbackUrl(origin, null)).toBe('https://indivisiblefairoaks.org/auth/callback');

      expect(buildCallbackUrl(origin, '//malicious.com')).toBe(
        'https://indivisiblefairoaks.org/auth/callback'
      );
    });
  });

  describe('Error Code to User Message Mapping', () => {
    /*
     * This block used to define its own `mapAuthError`, which mirrored the
     * component's branches. It therefore passed whether or not the page used
     * it, and it *pinned* the reflection bug: "formats unknown errors legibly"
     * asserted that arbitrary URL text became copy. The tests now call the
     * module the page calls.
     */
    it('maps Invalid_Token to clear user actionable guidance', () => {
      expect(describeLoginErrorCode('Invalid_Token')).toContain('invalid or has already been used');
    });

    it('maps an expired reset link to clear guidance', () => {
      expect(describeLoginErrorCode('reset_link_expired')).toContain(
        'password reset link has expired'
      );
    });

    it('does not format an unknown code into copy', () => {
      const copy = describeLoginErrorCode('Token_expired_or_revoked');
      expect(copy).not.toContain('Token expired or revoked');
      expect(copy).toBe(describeLoginErrorCode('anything-else'));
    });
  });
});
