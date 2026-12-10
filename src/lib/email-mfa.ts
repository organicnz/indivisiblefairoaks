/**
 * Client-safe email-MFA helpers.
 *
 * Email is not a native Supabase Auth factor. Supabase can upgrade a session to
 * AAL2 only for TOTP, phone or WebAuthn. This site therefore owns the email
 * factor: a short-lived code proves access to the account inbox, and a
 * server-side proof row records that proof for one Supabase session.
 *
 * Nothing in this file touches the database, cookies or crypto, so the account
 * panel and the challenge page can import the types and the display helpers
 * without pulling server code into the browser bundle.
 */

export const EMAIL_MFA_CODE_LENGTH = 6;
export const EMAIL_MFA_CODE_TTL_MS = 10 * 60_000;
export const EMAIL_MFA_PROOF_TTL_MS = 12 * 60 * 60_000;

/** App-metadata keys. App metadata is writable only with the service role. */
export const EMAIL_MFA_ENABLED_KEY = 'email_mfa_enabled';
export const EMAIL_MFA_EMAIL_KEY = 'email_mfa_email';
export const EMAIL_MFA_ENABLED_AT_KEY = 'email_mfa_enabled_at';

export type EmailMfaPurpose = 'enroll' | 'step_up';

export interface EmailMfaUserLike {
  email?: string | null;
  app_metadata?: Record<string, unknown> | null;
}

export interface EmailMfaState {
  /** True only when the flag is set and the enrolled address is still current. */
  enabled: boolean;
  /** The address that was verified when email codes were enabled. */
  email: string;
  /** True when email codes were enabled for a different address. */
  stale: boolean;
}

export function normalizeEmail(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

export function normalizeEmailMfaCode(value: string): string {
  return value.replace(/\D/g, '').slice(0, EMAIL_MFA_CODE_LENGTH);
}

export function isEmailMfaCodeShape(value: string): boolean {
  return new RegExp(`^\\d{${EMAIL_MFA_CODE_LENGTH}}$`).test(value);
}

/**
 * What the account's app metadata says about email MFA.
 *
 * The address is compared to the live account email on every read. A changed
 * email therefore turns the old setting off instead of sending a code to an
 * address the account no longer owns. The stale flag lets the panel explain
 * that state rather than silently showing "off".
 */
export function emailMfaState(user: EmailMfaUserLike | null | undefined): EmailMfaState {
  const metadata = user?.app_metadata ?? {};
  const enabledFlag = metadata[EMAIL_MFA_ENABLED_KEY] === true;
  const enrolledEmail = normalizeEmail(
    typeof metadata[EMAIL_MFA_EMAIL_KEY] === 'string'
      ? (metadata[EMAIL_MFA_EMAIL_KEY] as string)
      : ''
  );
  const currentEmail = normalizeEmail(user?.email);

  if (!enabledFlag) return { enabled: false, email: '', stale: false };
  if (!enrolledEmail || !currentEmail || enrolledEmail !== currentEmail) {
    return { enabled: false, email: enrolledEmail, stale: true };
  }
  return { enabled: true, email: enrolledEmail, stale: false };
}

export function hasEnabledEmailMfa(user: EmailMfaUserLike | null | undefined): boolean {
  return emailMfaState(user).enabled;
}

/**
 * A masked address for both screens. The volunteer only needs enough to
 * recognise the inbox; the full address is already in the account header.
 */
export function maskEmail(value: string | null | undefined): string {
  const email = normalizeEmail(value);
  const at = email.lastIndexOf('@');
  if (at <= 0) return email;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const visible = local.slice(0, 1);
  const hidden = Math.min(Math.max(local.length - 1, 1), 4);
  return `${visible}${'*'.repeat(hidden)}@${domain}`;
}
