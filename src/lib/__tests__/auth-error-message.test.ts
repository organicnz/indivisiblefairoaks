// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { describeAuthFailure } from '@/lib/auth-error-message';

function authError(code: string, message: string) {
  return Object.assign(new Error(message), { code, status: 429 });
}

describe('describeAuthFailure', () => {
  it('names the per-address wait instead of echoing the raw SDK message', () => {
    const failure = describeAuthFailure(
      authError(
        'over_email_send_rate_limit',
        'For security purposes, you can only request this after 46 seconds.'
      )
    );

    expect(failure).toEqual({
      message: 'Please wait 46 seconds before requesting another email.',
      cooldownSeconds: 46,
    });
  });

  it('explains the hourly project-wide email quota without a fake cooldown', () => {
    const failure = describeAuthFailure(
      authError('over_email_send_rate_limit', 'email rate limit exceeded')
    );

    expect(failure.cooldownSeconds).toBeNull();
    expect(failure.message).toContain('hourly authentication email limit');
    expect(failure.message).toContain('use password sign-in');
    expect(failure.message).not.toContain('rate limit exceeded');
  });

  it('does not offer a password to a reset or sign-up flow', () => {
    const reset = describeAuthFailure(
      authError('over_email_send_rate_limit', 'email rate limit exceeded'),
      'reset'
    );
    expect(reset.message).toContain('hourly authentication email limit');
    expect(reset.message).not.toContain('password');

    const signup = describeAuthFailure(
      authError('over_email_send_rate_limit', 'email rate limit exceeded'),
      'sign-up'
    );
    expect(signup.message).toContain('create the account with a password');
  });

  it('handles the general request limiter separately', () => {
    const failure = describeAuthFailure(authError('over_request_rate_limit', 'Request rate limit'));

    expect(failure.message).toContain('Too many attempts');
    expect(failure.cooldownSeconds).toBe(60);
  });

  it('explains an address excluded by the built-in sender', () => {
    const failure = describeAuthFailure(
      authError('email_address_not_authorized', 'Email address not authorized')
    );

    expect(failure.message).toContain('not authorized');
    expect(failure.cooldownSeconds).toBeNull();
  });

  it('explains invalid addresses and disabled sign-ups', () => {
    expect(describeAuthFailure(authError('email_address_invalid', 'Invalid email')).message).toBe(
      "That email address doesn't look valid. Check it and try again."
    );
    expect(describeAuthFailure(authError('signup_disabled', 'Signups not allowed')).message).toBe(
      'New account sign-ups are disabled. Sign in with an existing account.'
    );
  });

  it('explains a disabled email provider under either GoTrue code', () => {
    for (const code of ['email_provider_disabled', 'otp_disabled']) {
      expect(describeAuthFailure(authError(code, 'Provider disabled')).message).toBe(
        'Email authentication is currently disabled for this site.'
      );
    }
  });

  it('uses the singular for a one-second cooldown', () => {
    expect(
      describeAuthFailure(
        authError(
          'over_email_send_rate_limit',
          'For security purposes, you can only request this after 1 second.'
        )
      ).message
    ).toBe('Please wait 1 second before requesting another email.');
  });

  it('recognizes the project quota from the message when no code is attached', () => {
    expect(describeAuthFailure(new Error('email rate limit exceeded')).message).toContain(
      'hourly authentication email limit'
    );
  });

  it('falls back for a thrown non-object', () => {
    expect(describeAuthFailure(null)).toEqual({
      message: 'The request failed. Please try again.',
      cooldownSeconds: null,
    });
  });

  it('keeps a useful message from any other auth error', () => {
    expect(describeAuthFailure(new Error('Invalid login credentials'))).toEqual({
      message: 'Invalid login credentials',
      cooldownSeconds: null,
    });
  });

  it('falls back when the thrown value carries no message', () => {
    expect(describeAuthFailure({ status: 500 })).toEqual({
      message: 'The request failed. Please try again.',
      cooldownSeconds: null,
    });
  });
});
