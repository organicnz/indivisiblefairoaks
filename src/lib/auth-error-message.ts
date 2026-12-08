/**
 * Turn a Supabase Auth error into copy a person can act on.
 *
 * GoTrue distinguishes two limits that both arrive as
 * `over_email_send_rate_limit`: a 60-second cooldown for one address
 * ("you can only request this after 46 seconds") and the project-wide hourly
 * email quota ("email rate limit exceeded"). The second one is a site
 * configuration limit, not a broken mailbox, and the raw message gives the
 * reader no way to tell the difference. It is also the one an app makes worse
 * by inviting a retry, so the description carries the cooldown the form should
 * enforce.
 */
import { AUTH_REQUEST_COOLDOWN_SECONDS, EMAIL_COOLDOWN_MAX_SECONDS } from '@/lib/auth-limits';

export type AuthAction = 'sign-in' | 'reset' | 'sign-up';

type AuthFailureDescription = {
  message: string;
  /** Seconds to keep an email action disabled; null when waiting does not help. */
  cooldownSeconds: number | null;
};

const PROJECT_EMAIL_LIMIT: Record<AuthAction, string> = {
  'sign-in':
    'This site has reached its hourly authentication email limit. Please try again later, or use password sign-in.',
  reset: 'This site has reached its hourly authentication email limit. Please try again later.',
  'sign-up':
    'This site has reached its hourly authentication email limit. Please try again later, or create the account with a password.',
};
const REQUEST_LIMIT = 'Too many attempts. Please wait a moment and try again.';
const GENERIC_FAILURE = 'The request failed. Please try again.';

function read(error: unknown): { code: string; message: string } {
  if (!error || typeof error !== 'object') return { code: '', message: '' };
  const record = error as Record<string, unknown>;
  return {
    code: typeof record.code === 'string' ? record.code : '',
    message: typeof record.message === 'string' ? record.message : '',
  };
}

function cooldown(seconds: number): number {
  return Math.min(EMAIL_COOLDOWN_MAX_SECONDS, Math.max(1, Math.floor(seconds)));
}

export function describeAuthFailure(
  error: unknown,
  action: AuthAction = 'sign-in'
): AuthFailureDescription {
  const { code, message } = read(error);
  const wait = /after (\d+) seconds?/i.exec(message);

  // The per-address message names exactly how long to wait. Honour it even if
  // the SDK version does not attach a code yet.
  if (wait) {
    const seconds = cooldown(Number(wait[1]));
    return {
      message: `Please wait ${seconds} ${seconds === 1 ? 'second' : 'seconds'} before requesting another email.`,
      cooldownSeconds: seconds,
    };
  }

  if (code === 'over_email_send_rate_limit' || /email rate limit/i.test(message)) {
    // The project-wide ceiling is hourly, and GoTrue does not include a
    // Retry-After. A short client timer here would re-enable the action while
    // the quota is still exhausted, so the copy carries the guidance instead.
    return { message: PROJECT_EMAIL_LIMIT[action], cooldownSeconds: null };
  }

  if (code === 'over_request_rate_limit' || /request rate limit/i.test(message)) {
    return { message: REQUEST_LIMIT, cooldownSeconds: AUTH_REQUEST_COOLDOWN_SECONDS };
  }

  if (code === 'email_address_not_authorized') {
    return {
      message: 'This email address is not authorized to receive emails from this site.',
      cooldownSeconds: null,
    };
  }

  if (code === 'email_address_invalid') {
    return {
      message: "That email address doesn't look valid. Check it and try again.",
      cooldownSeconds: null,
    };
  }

  if (code === 'email_provider_disabled' || code === 'otp_disabled') {
    return {
      message: 'Email authentication is currently disabled for this site.',
      cooldownSeconds: null,
    };
  }

  if (code === 'signup_disabled') {
    return {
      message: 'New account sign-ups are disabled. Sign in with an existing account.',
      cooldownSeconds: null,
    };
  }

  return { message: message || GENERIC_FAILURE, cooldownSeconds: null };
}
