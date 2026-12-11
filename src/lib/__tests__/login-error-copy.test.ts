// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { describeLoginErrorCode } from '@/lib/login-error-copy';

/**
 * `/login?error=` is attacker-controlled: it is the only part of a failed auth
 * callback an outsider chooses. These assert that a URL can select a known
 * message but can never write one.
 */
describe('describeLoginErrorCode', () => {
  it('maps the only two codes that can reach /login', () => {
    expect(describeLoginErrorCode('Invalid_Token')).toContain('invalid or has already been used');
    expect(describeLoginErrorCode('reset_link_expired')).toContain(
      'password reset link has expired'
    );
  });

  it('matches case-insensitively, so a spelling change cannot drop specific copy', () => {
    expect(describeLoginErrorCode('INVALID_TOKEN')).toBe(describeLoginErrorCode('invalid_token'));
    expect(describeLoginErrorCode('  Reset_Link_Expired  ')).toBe(
      describeLoginErrorCode('reset_link_expired')
    );
  });

  it('does not invent copy for a code no caller can produce', () => {
    // `admin_required` goes to `/account`; the callback maps GoTrue failures
    // (`otp_expired`, `access_denied`) onto `Invalid_Token`. Each would collapse
    // to the generic sentence if a later caller emitted it, which is the honest
    // answer — the map names no failure the site cannot describe.
    for (const code of ['admin_required', 'otp_expired', 'access_denied', 'server_error']) {
      expect(describeLoginErrorCode(code)).toBe(describeLoginErrorCode('some-unmapped-code'));
    }
  });

  it('never reflects an unknown value, however plausible it looks', () => {
    const phishing = 'Your account is locked. Call 555-0100 and read us the code.';
    const copy = describeLoginErrorCode(phishing);

    expect(copy).not.toBeNull();
    expect(copy).not.toContain('555-0100');
    expect(copy).not.toContain('locked');
    expect(copy).toBe(describeLoginErrorCode('Token_expired_or_revoked'));
  });

  it('does not read inherited object properties as codes', () => {
    // `constructor` and `__proto__` are inherited by every plain object. They
    // must reach the generic sentence, not render `function Object()` or
    // `[object Object]` on the login page.
    for (const code of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
      expect(describeLoginErrorCode(code)).toBe(describeLoginErrorCode('unknown-code'));
    }
  });

  it('treats an absent or empty parameter as no message', () => {
    expect(describeLoginErrorCode(null)).toBeNull();
    expect(describeLoginErrorCode(undefined)).toBeNull();
    expect(describeLoginErrorCode('')).toBeNull();
    expect(describeLoginErrorCode('   ')).toBeNull();
  });
});
