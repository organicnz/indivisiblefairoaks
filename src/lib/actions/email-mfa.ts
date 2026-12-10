'use server';

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  EMAIL_MFA_EMAIL_KEY,
  EMAIL_MFA_ENABLED_AT_KEY,
  EMAIL_MFA_ENABLED_KEY,
  type EmailMfaPurpose,
  emailMfaState,
  isEmailMfaCodeShape,
  maskEmail,
  normalizeEmail,
  normalizeEmailMfaCode,
} from '@/lib/email-mfa';
import {
  checkEmailMfaProof,
  clearEmailMfaProofCookie,
  EMAIL_MFA_CHALLENGES_TABLE,
  EMAIL_MFA_PROOFS_TABLE,
  emailMfaChallengeExpiry,
  emailMfaProofExpiry,
  generateEmailMfaCode,
  generateEmailMfaProofToken,
  hashEmailMfaCode,
  hashEmailMfaProofToken,
  newEmailMfaChallengeId,
  sendEmailMfaCodeEmail,
  setEmailMfaProofCookie,
} from '@/lib/email-mfa-server';
import { assertMfaVerified, hasVerifiedTotpFactor, type MfaFailureReason } from '@/lib/mfa-guard';
import { rateLimit } from '@/lib/rate-limit';
import { createAdminClient, createServerClient } from '@/lib/supabase-server';

export type EmailMfaStatus =
  | {
      enabled: boolean;
      email: string;
      stale: boolean;
      proofValid: boolean;
    }
  | { error: string };

export type SendEmailMfaCodeResult =
  | { sent: true; email: string }
  | { error: string; reason?: MfaFailureReason };

export type VerifyEmailMfaCodeResult = { success: true } | { error: string };

export type DisableEmailMfaResult =
  | { success: true }
  | { error: string; reason?: MfaFailureReason };

type UntypedClient = SupabaseClient;

function untyped(client: unknown): UntypedClient {
  return client as UntypedClient;
}

function isPurpose(value: unknown): value is EmailMfaPurpose {
  return value === 'enroll' || value === 'step_up';
}

/**
 * The account panel's read path.
 *
 * `proofValid` is scoped to the current Supabase session by RLS. It tells the
 * challenge page whether this tab can already pass, and it tells the panel
 * whether a step-up is needed before a sensitive change.
 */
export async function getEmailMfaStatusAction(): Promise<EmailMfaStatus> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not signed in. Sign in again and retry.' };

  const state = emailMfaState(user);
  const proof = state.enabled ? await checkEmailMfaProof(supabase, user.id) : 'invalid';
  if (proof === 'error') {
    return { error: 'Could not check your email verification status. Try again in a moment.' };
  }

  return {
    enabled: state.enabled,
    email: maskEmail(user.email),
    stale: state.stale,
    proofValid: proof === 'valid',
  };
}

/**
 * Send a six-digit code to the account's current email address.
 *
 * The code is stored as a salted hash and expires after ten minutes. The email
 * contains no sign-in link: this is a step-up inside an authenticated session,
 * not a passwordless login path.
 */
export async function sendEmailMfaCodeAction(
  purpose: EmailMfaPurpose
): Promise<SendEmailMfaCodeResult> {
  if (!isPurpose(purpose)) return { error: 'Invalid email verification request.' };

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not signed in. Sign in again and retry.' };

  const email = normalizeEmail(user.email);
  if (!email) return { error: 'This account has no email address.' };

  const gate = rateLimit(`email-mfa-send:${user.id}`, 3, 10 * 60_000);
  if (!gate.ok) {
    return { error: `Too many codes requested. Try again in ${gate.retryAfterSec}s.` };
  }

  const state = emailMfaState(user);
  if (purpose === 'step_up' && !state.enabled) {
    return { error: 'Email verification is not enabled for this account.' };
  }
  if (purpose === 'enroll' && state.enabled) {
    return { error: 'Email verification codes are already enabled.' };
  }

  /*
   * Adding a second factor to an account that already has one needs proof of
   * the existing factor. Otherwise a stolen password could enroll an attacker's
   * inbox and lock the real owner out. A first factor may be enrolled from an
   * ordinary signed-in session; there is nothing else to prove yet.
   */
  if (purpose === 'enroll') {
    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
    if (factorsError || !factors) {
      return { error: 'Could not read your two-factor setup. Try again in a moment.' };
    }
    if (hasVerifiedTotpFactor(factors)) {
      const mfa = await assertMfaVerified(supabase);
      if (!mfa.ok) return { error: mfa.error, reason: mfa.reason };
    }
  }

  try {
    const admin = await createAdminClient();
    const now = new Date().toISOString();

    // Only the newest code may work. This also clears an abandoned enrollment.
    const { error: clearError } = await untyped(admin)
      .from(EMAIL_MFA_CHALLENGES_TABLE)
      .update({ consumed_at: now })
      .eq('user_id', user.id)
      .is('consumed_at', null);
    if (clearError) {
      return { error: 'Could not prepare a verification code. Try again in a moment.' };
    }

    const challengeId = newEmailMfaChallengeId();
    const code = generateEmailMfaCode();
    const { error: insertError } = await untyped(admin)
      .from(EMAIL_MFA_CHALLENGES_TABLE)
      .insert({
        id: challengeId,
        user_id: user.id,
        purpose,
        email,
        code_hash: hashEmailMfaCode(challengeId, code),
        expires_at: emailMfaChallengeExpiry(),
      });
    if (insertError) {
      // A concurrent send won the one-active-challenge index. Its code is the
      // one that can work; do not send a second email for a dead row.
      if (insertError.code === '23505') {
        return { error: 'A newer code was requested. Use that one or try again.' };
      }
      return { error: 'Could not prepare a verification code. Try again in a moment.' };
    }

    const sent = await sendEmailMfaCodeEmail({
      to: email,
      code,
      purpose,
      challengeId,
    });
    if (!sent.ok) {
      await untyped(admin).from(EMAIL_MFA_CHALLENGES_TABLE).delete().eq('id', challengeId);
      console.error('[email-mfa] code delivery failed', {
        status: sent.status,
        error: sent.error.slice(0, 200),
      });
      return { error: 'Could not send the code. Check your email address and try again.' };
    }

    return { sent: true, email: maskEmail(email) };
  } catch {
    return { error: 'Could not send the code. Try again in a moment.' };
  }
}

/**
 * Verify the latest code and issue a proof for this browser session.
 *
 * The database function consumes the row atomically, so two concurrent
 * submissions cannot both succeed. The proof row is scoped to the Supabase
 * `session_id`, which means a token copied to another session is useless.
 */
export async function verifyEmailMfaCodeAction(rawCode: string): Promise<VerifyEmailMfaCodeResult> {
  const code = normalizeEmailMfaCode(rawCode);
  if (!isEmailMfaCodeShape(code)) {
    return { error: 'Enter the six-digit code from your email.' };
  }

  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not signed in. Sign in again and retry.' };

  const email = normalizeEmail(user.email);
  if (!email) return { error: 'This account has no email address.' };

  const gate = rateLimit(`email-mfa-verify:${user.id}`, 10, 10 * 60_000);
  if (!gate.ok) {
    return { error: `Too many verification attempts. Try again in ${gate.retryAfterSec}s.` };
  }

  try {
    const admin = await createAdminClient();
    const { data: challenge, error: challengeError } = await untyped(admin)
      .from(EMAIL_MFA_CHALLENGES_TABLE)
      .select('id, purpose, email, expires_at')
      .eq('user_id', user.id)
      .eq('email', email)
      .is('consumed_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (challengeError) {
      return { error: 'Could not check that code. Try again in a moment.' };
    }
    if (!challenge) {
      return { error: 'That code is not valid or has expired. Request a new one.' };
    }

    const row = challenge as {
      id: string;
      purpose: string;
      email: string;
      expires_at: string;
    };
    if (Date.parse(row.expires_at) <= Date.now()) {
      return { error: 'That code has expired. Request a new one.' };
    }
    if (!isPurpose(row.purpose)) {
      return { error: 'That code is not valid or has expired. Request a new one.' };
    }

    const { data: consumedRows, error: consumeError } = await untyped(admin).rpc(
      'consume_email_mfa_challenge',
      {
        p_id: row.id,
        p_code_hash: hashEmailMfaCode(row.id, code),
      }
    );
    const consumed = (Array.isArray(consumedRows) ? consumedRows[0] : consumedRows) as
      | { was_consumed?: boolean }
      | null
      | undefined;
    if (consumeError || !consumed?.was_consumed) {
      return { error: 'That code is not valid or has expired. Request a new one.' };
    }

    const { data: latest, error: latestError } = await admin.auth.admin.getUserById(user.id);
    if (latestError || !latest.user) {
      return { error: 'Could not read the account after verification. Try again.' };
    }
    const currentUser = latest.user;
    const currentState = emailMfaState(currentUser);
    if (row.purpose === 'step_up' && !currentState.enabled) {
      return { error: 'Email verification is not enabled for this account.' };
    }

    if (row.purpose === 'enroll') {
      const metadata = { ...currentUser.app_metadata };
      metadata[EMAIL_MFA_ENABLED_KEY] = true;
      metadata[EMAIL_MFA_EMAIL_KEY] = email;
      metadata[EMAIL_MFA_ENABLED_AT_KEY] = new Date().toISOString();
      const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
        app_metadata: metadata,
      });
      if (updateError) {
        return { error: 'Could not enable email codes. Try again in a moment.' };
      }
    }

    const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
    const sessionId = claimsData?.claims?.session_id;
    if (claimsError || !sessionId) {
      return {
        error: 'Could not tie the code to this browser session. Sign in again and retry.',
      };
    }

    const token = generateEmailMfaProofToken();
    const expiresAt = emailMfaProofExpiry();

    const { error: deleteError } = await untyped(admin)
      .from(EMAIL_MFA_PROOFS_TABLE)
      .delete()
      .eq('user_id', user.id)
      .eq('session_id', sessionId);
    if (deleteError) {
      return { error: 'Could not start the verified session. Try again in a moment.' };
    }

    const { error: proofError } = await untyped(admin)
      .from(EMAIL_MFA_PROOFS_TABLE)
      .insert({
        user_id: user.id,
        session_id: sessionId,
        token_hash: hashEmailMfaProofToken(token),
        email,
        expires_at: expiresAt,
      });
    if (proofError) {
      return { error: 'Could not save the verified session. Try again in a moment.' };
    }

    try {
      await setEmailMfaProofCookie(token, expiresAt);
    } catch {
      await untyped(admin)
        .from(EMAIL_MFA_PROOFS_TABLE)
        .delete()
        .eq('token_hash', hashEmailMfaProofToken(token));
      return { error: 'Could not save the verified session in this browser. Try again.' };
    }

    return { success: true };
  } catch {
    return { error: 'Could not verify that code. Try again in a moment.' };
  }
}

/**
 * Turn email codes off.
 *
 * An administrator must keep at least one second factor. An ordinary account
 * may remove its only one, matching the optional policy.
 */
export async function disableEmailMfaAction(): Promise<DisableEmailMfaResult> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: 'Not signed in. Sign in again and retry.' };

  const mfa = await assertMfaVerified(supabase);
  if (!mfa.ok) return { error: mfa.error, reason: mfa.reason };

  const state = emailMfaState(user);
  if (!state.enabled && !state.stale) return { success: true };

  if (state.enabled) {
    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('is_admin')
      .or(`id.eq.${user.id},user_id.eq.${user.id}`)
      .single();
    if (profileError && profileError.code !== 'PGRST116') {
      return { error: 'Could not verify your account role. Nothing was changed — try again.' };
    }
    if (profile?.is_admin === true) {
      const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
      if (factorsError || !factors) {
        return { error: 'Could not verify your other second factors. Try again.' };
      }
      if (!hasVerifiedTotpFactor(factors)) {
        return {
          error:
            'Administrator accounts must keep at least one second factor. Add an authenticator app before turning off email codes.',
          reason: 'step_up_required',
        };
      }
    }
  }

  try {
    const admin = await createAdminClient();
    const { data: latest, error: latestError } = await admin.auth.admin.getUserById(user.id);
    if (latestError || !latest.user) {
      return { error: 'Could not read the account. Try again in a moment.' };
    }

    const metadata = { ...latest.user.app_metadata };
    delete metadata[EMAIL_MFA_ENABLED_KEY];
    delete metadata[EMAIL_MFA_EMAIL_KEY];
    delete metadata[EMAIL_MFA_ENABLED_AT_KEY];

    const { error: updateError } = await admin.auth.admin.updateUserById(user.id, {
      app_metadata: metadata,
    });
    if (updateError) return { error: 'Could not turn off email codes. Try again in a moment.' };

    await untyped(admin).from(EMAIL_MFA_PROOFS_TABLE).delete().eq('user_id', user.id);
    await untyped(admin)
      .from(EMAIL_MFA_CHALLENGES_TABLE)
      .update({ consumed_at: new Date().toISOString() })
      .eq('user_id', user.id)
      .is('consumed_at', null);
    await clearEmailMfaProofCookie();

    return { success: true };
  } catch {
    return { error: 'Could not turn off email codes. Try again in a moment.' };
  }
}
