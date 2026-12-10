// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  EMAIL_MFA_EMAIL_KEY,
  EMAIL_MFA_ENABLED_KEY,
  emailMfaState,
  hasEnabledEmailMfa,
  isEmailMfaCodeShape,
  maskEmail,
  normalizeEmail,
  normalizeEmailMfaCode,
} from '@/lib/email-mfa';

describe('email MFA state', () => {
  it('is enabled only when the flag is set and the enrolled address is current', () => {
    expect(
      emailMfaState({
        email: 'Member@Example.com',
        app_metadata: {
          [EMAIL_MFA_ENABLED_KEY]: true,
          [EMAIL_MFA_EMAIL_KEY]: 'member@example.com',
        },
      })
    ).toEqual({ enabled: true, email: 'member@example.com', stale: false });
  });

  it('is off when the flag is absent', () => {
    expect(
      emailMfaState({
        email: 'member@example.com',
        app_metadata: { [EMAIL_MFA_EMAIL_KEY]: 'member@example.com' },
      })
    ).toEqual({ enabled: false, email: '', stale: false });
  });

  it('is stale when the account email changed after enrollment', () => {
    expect(
      emailMfaState({
        email: 'new@example.com',
        app_metadata: {
          [EMAIL_MFA_ENABLED_KEY]: true,
          [EMAIL_MFA_EMAIL_KEY]: 'old@example.com',
        },
      })
    ).toEqual({ enabled: false, email: 'old@example.com', stale: true });
  });

  it('is stale when the flag is set without an enrolled address', () => {
    expect(
      emailMfaState({
        email: 'member@example.com',
        app_metadata: { [EMAIL_MFA_ENABLED_KEY]: true },
      })
    ).toEqual({ enabled: false, email: '', stale: true });
  });

  it('is stale when the account has no current email', () => {
    expect(
      emailMfaState({
        email: null,
        app_metadata: {
          [EMAIL_MFA_ENABLED_KEY]: true,
          [EMAIL_MFA_EMAIL_KEY]: 'old@example.com',
        },
      })
    ).toEqual({ enabled: false, email: 'old@example.com', stale: true });
  });

  it('treats a non-boolean flag as off', () => {
    expect(
      emailMfaState({
        email: 'member@example.com',
        app_metadata: {
          [EMAIL_MFA_ENABLED_KEY]: 'true',
          [EMAIL_MFA_EMAIL_KEY]: 'member@example.com',
        },
      })
    ).toEqual({ enabled: false, email: '', stale: false });
  });

  it('exposes the enabled boolean', () => {
    expect(
      hasEnabledEmailMfa({
        email: 'member@example.com',
        app_metadata: {
          [EMAIL_MFA_ENABLED_KEY]: true,
          [EMAIL_MFA_EMAIL_KEY]: 'member@example.com',
        },
      })
    ).toBe(true);
    expect(hasEnabledEmailMfa(null)).toBe(false);
  });
});

describe('email MFA input helpers', () => {
  it('normalizes addresses for comparison', () => {
    expect(normalizeEmail('  Member@Example.COM ')).toBe('member@example.com');
    expect(normalizeEmail(null)).toBe('');
  });

  it('keeps only six digits from a pasted code', () => {
    expect(normalizeEmailMfaCode(' 12-34 56 78')).toBe('123456');
    expect(normalizeEmailMfaCode('abc')).toBe('');
  });

  it('accepts exactly six digits', () => {
    expect(isEmailMfaCodeShape('000000')).toBe(true);
    expect(isEmailMfaCodeShape('12345')).toBe(false);
    expect(isEmailMfaCodeShape('1234567')).toBe(false);
    expect(isEmailMfaCodeShape('12345a')).toBe(false);
  });

  it('masks the local part but leaves the domain recognizable', () => {
    expect(maskEmail('member@example.com')).toBe('m****@example.com');
    expect(maskEmail('a@example.com')).toBe('a*@example.com');
    expect(maskEmail('not-an-email')).toBe('not-an-email');
    expect(maskEmail('')).toBe('');
  });
});
