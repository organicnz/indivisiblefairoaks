import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { brandShell, escapeHtml, sendEmail, stripControls } from '@/lib/email';
import {
  EMAIL_MFA_CODE_LENGTH,
  EMAIL_MFA_CODE_TTL_MS,
  EMAIL_MFA_PROOF_TTL_MS,
  type EmailMfaPurpose,
} from '@/lib/email-mfa';

export const EMAIL_MFA_PROOF_COOKIE = 'email_mfa_proof';
export const EMAIL_MFA_CHALLENGES_TABLE = 'email_mfa_challenges';
export const EMAIL_MFA_PROOFS_TABLE = 'email_mfa_proofs';

export type EmailMfaProofStatus = 'valid' | 'invalid' | 'error';

/** Six digits from a uniform generator, including leading zeroes. */
export function generateEmailMfaCode(): string {
  return randomInt(0, 10 ** EMAIL_MFA_CODE_LENGTH)
    .toString()
    .padStart(EMAIL_MFA_CODE_LENGTH, '0');
}

export function newEmailMfaChallengeId(): string {
  return randomUUID();
}

/**
 * The challenge id is a random UUID and acts as the per-code salt. A database
 * reader cannot precompute one table of hashes for every six-digit code, and
 * the hash never leaves the service-role boundary.
 */
export function hashEmailMfaCode(challengeId: string, code: string): string {
  return createHash('sha256').update(`${challengeId}:${code}`, 'utf8').digest('hex');
}

export function generateEmailMfaProofToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Proof tokens carry 256 bits, so a plain SHA-256 hash is enough. */
export function hashEmailMfaProofToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function emailMfaChallengeExpiry(now = Date.now()): string {
  return new Date(now + EMAIL_MFA_CODE_TTL_MS).toISOString();
}

export function emailMfaProofExpiry(now = Date.now()): string {
  return new Date(now + EMAIL_MFA_PROOF_TTL_MS).toISOString();
}

/**
 * Read the proof cookie without assuming a request scope.
 *
 * A unit test or a static render has no cookie store. Returning an empty token
 * makes the proof check answer "invalid" instead of throwing.
 */
export async function readEmailMfaProofToken(): Promise<string> {
  try {
    const store = await cookies();
    return store.get(EMAIL_MFA_PROOF_COOKIE)?.value ?? '';
  } catch {
    return '';
  }
}

export async function setEmailMfaProofCookie(token: string, expiresAt: string): Promise<void> {
  const store = await cookies();
  store.set(EMAIL_MFA_PROOF_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: new Date(expiresAt),
  });
}

export async function clearEmailMfaProofCookie(): Promise<void> {
  try {
    const store = await cookies();
    store.delete(EMAIL_MFA_PROOF_COOKIE);
  } catch {
    // A server component cannot mutate cookies. The proof row is deleted too,
    // so a stale browser cookie cannot pass the database check.
  }
}

function untyped(supabase: unknown): SupabaseClient {
  return supabase as SupabaseClient;
}

/**
 * Is the current browser session carrying a valid email-MFA proof?
 *
 * The row is scoped to the user and to the Supabase `session_id` claim by RLS,
 * so a proof copied into another browser session does not work. The query is
 * deliberately made through the caller's session client, not the service role.
 */
export async function checkEmailMfaProof(
  supabase: unknown,
  userId: string
): Promise<EmailMfaProofStatus> {
  const token = await readEmailMfaProofToken();
  if (!token) return 'invalid';

  try {
    const { data, error } = await untyped(supabase)
      .from(EMAIL_MFA_PROOFS_TABLE)
      .select('id')
      .eq('user_id', userId)
      .eq('token_hash', hashEmailMfaProofToken(token))
      .maybeSingle();
    if (error) return 'error';
    return data ? 'valid' : 'invalid';
  } catch {
    return 'error';
  }
}

/**
 * Send the code with the same branded shell as every other transactional mail.
 *
 * The message contains no sign-in link. The code is only useful inside an
 * already authenticated session, which keeps the email factor a step-up rather
 * than a passwordless way in.
 */
export async function sendEmailMfaCodeEmail(input: {
  to: string;
  code: string;
  purpose: EmailMfaPurpose;
  challengeId: string;
}): Promise<{ ok: true } | { ok: false; error: string; status: number }> {
  const code = stripControls(input.code);
  const action =
    input.purpose === 'enroll'
      ? 'turn on email verification codes'
      : 'finish signing in to your account';
  const body = `
    <p style="margin:0 0 8px;color:#94A3B8;font-size:10px;font-weight:900;letter-spacing:0.2em;text-transform:uppercase;">Verification code</p>
    <p style="margin:0 0 24px;color:#E2E8F0;font-size:15px;line-height:1.7;">Enter this code to ${action}:</p>
    <div style="margin:0 0 24px;padding:22px 16px;background:#0F172A;border:1px solid rgba(59,130,246,0.35);border-radius:14px;text-align:center;">
      <span style="display:inline-block;color:#FFFFFF;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:38px;font-weight:900;letter-spacing:0.35em;line-height:1;padding-left:0.35em;">${escapeHtml(code)}</span>
    </div>
    <p style="margin:0 0 12px;color:#CBD5E1;font-size:13px;line-height:1.7;">The code expires in 10 minutes and works once.</p>
    <p style="margin:0;color:#94A3B8;font-size:12px;line-height:1.7;">If you did not ask for this code, do not enter it. Someone may have your password — change it from Account Settings.</p>
  `;

  const result = await sendEmail({
    to: input.to,
    subject: 'Your Indivisible Fair Oaks verification code',
    html: brandShell({
      eyebrow: 'Account Security',
      body,
      footer: 'Never share this code with anyone',
    }),
    text: `Your Indivisible Fair Oaks verification code is ${code}. It expires in 10 minutes and works once. If you did not ask for it, do not enter it.`,
    tags: [{ name: 'type', value: 'email-mfa' }],
    idempotencyKey: `email-mfa:${input.challengeId}`,
  });

  return result.ok ? { ok: true } : { ok: false, error: result.error, status: result.status };
}
