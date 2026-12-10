'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  getEmailMfaStatusAction,
  sendEmailMfaCodeAction,
  verifyEmailMfaCodeAction,
} from '@/lib/actions/email-mfa';
import { redeemMfaRecoveryCodeAction } from '@/lib/actions/mfa-recovery';
import { isEmailMfaCodeShape, normalizeEmailMfaCode } from '@/lib/email-mfa';
import { getSafeNextPath } from '@/lib/safe-redirect';
import { createClient } from '@/lib/supabase';

/**
 * Why the page decided not to show a code box.
 *
 * Naming the outcome breaks the redirect loop: the user can act on it.
 */
type GateOutcome =
  | { kind: 'challenge' }
  | { kind: 'already-verified' }
  | { kind: 'no-factor'; factorTypes: string[] }
  | { kind: 'unreadable'; detail: string };

/** Only TOTP can be answered with a 6-digit code from an authenticator app. */
const TOTP = 'totp';

/**
 * How long the mount gate waits before showing the retryable fault.
 *
 * Generous enough not to fire on a slow phone, short enough that a dead network
 * is not mistaken for a working spinner. The user can always reload; what they
 * cannot do is tell a hung request from a slow one.
 */
const CHECK_TIMEOUT_MS = 10_000;

/**
 * Verified factor types, for the "this account has X, not Y" message.
 *
 * Read from a parameter rather than from `factors.all` at the call site, so the
 * `no-factor` branch below can pass the bucket it already read.
 */
function factorTypesOf(factors: { factor_type?: string; status?: string }[]): string[] {
  return [
    ...new Set(
      factors.filter((f) => f.status === 'verified').map((f) => f.factor_type ?? 'unknown')
    ),
  ];
}

export function useMfaGate() {
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(true);
  const [outcome, setOutcome] = useState<GateOutcome | null>(null);
  const [useRecoveryCode, setUseRecoveryCode] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryReset, setRecoveryReset] = useState(false);
  const [recoveryWarning, setRecoveryWarning] = useState('');
  const [availableFactors, setAvailableFactors] = useState<
    { id: string; friendly_name?: string }[]
  >([]);
  const [selectedFactorId, setSelectedFactorId] = useState('');
  const [method, setMethodState] = useState<'totp' | 'email'>('totp');
  const [emailStatus, setEmailStatus] = useState<{
    enabled: boolean;
    email: string;
  } | null>(null);
  const [emailSent, setEmailSent] = useState(false);
  const [emailCode, setEmailCode] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  // A ref, because `loading`/`emailSending` are state: two submits in one
  // commit both read the old `false`. The disabled button is rendered a commit
  // later and cannot cover a second event in the same tick.
  const submittingRef = useRef(false);
  const emailSendingRef = useRef(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  // In a ref, not a dep. `createClient()` builds a new object on every render,
  // so putting it in the dependency array re-ran the gate effect on every
  // state change — and since the effect calls `setOutcome`, that is an
  // unbounded render loop. The gate is a mount-time decision about the session,
  // not something a re-render should recompute.
  //
  // `useRef(createClient())` evaluates `createClient()` on *every* render and
  // discards the result — the ref stores the first value but the argument is
  // always called. `useMemo` is the memoisation the comment describes.
  const supabase = useMemo(() => (typeof window !== 'undefined' ? createClient() : null), []);

  // Where to go once the step-up is complete. `getSafeNextPath` is the same guard
  // the login page and middleware use, so `?next=` cannot become an open
  // redirect by way of the challenge page.
  const destination = getSafeNextPath(searchParams.get('next'), '/account') ?? '/account';

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;

    // A hung Supabase or server-action call must not leave the user on a spinner
    // forever with no way forward.
    const settle = setTimeout(() => {
      if (!cancelled) {
        setOutcome({ kind: 'unreadable', detail: 'The check did not complete in time.' });
        setChecking(false);
      }
    }, CHECK_TIMEOUT_MS);

    async function checkAal() {
      if (!supabase) return;

      // App-owned email MFA is not in the Supabase AAL. A proof for this session
      // is the email half of the gate, so read it before deciding that AAL1 is
      // the end of the road.
      const emailResult = await getEmailMfaStatusAction();
      if (cancelled) return;
      if ('error' in emailResult) {
        clearTimeout(settle);
        setOutcome({ kind: 'unreadable', detail: emailResult.error });
        setChecking(false);
        return;
      }
      setEmailStatus(emailResult.enabled ? { enabled: true, email: emailResult.email } : null);
      if (emailResult.proofValid) {
        clearTimeout(settle);
        setOutcome({ kind: 'already-verified' });
        setChecking(false);
        return;
      }

      const { data, error: aalError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      clearTimeout(settle);
      if (cancelled) return;
      if (aalError) {
        setOutcome({ kind: 'unreadable', detail: aalError.message });
        setChecking(false);
        return;
      }

      // AAL2 is Supabase's own proof. It is enough for every surface, including
      // an admin surface that also has email codes enabled.
      if (data.currentLevel === 'aal2') {
        setOutcome({ kind: 'already-verified' });
        setChecking(false);
        return;
      }

      // No verified Supabase factor means `nextLevel === currentLevel`. That is
      // either "nothing to step up to" or "email is the only factor".
      if (data.nextLevel === data.currentLevel && !emailResult.enabled) {
        setOutcome({ kind: 'already-verified' });
        setChecking(false);
        return;
      }

      const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
      if (cancelled) return;
      if (factorsError) {
        // Deliberately NOT a redirect to /login. That page bounces a signed-in
        // user straight back to /account, whose gate sends them here again.
        setOutcome({ kind: 'unreadable', detail: factorsError.message });
        setChecking(false);
        return;
      }

      const verified = factors?.all?.filter((f) => f.status === 'verified') ?? [];

      // `factor_type` is load-bearing here. `listFactors().all` mixes totp,
      // phone and webauthn; picking the first verified factor of *any* type and
      // rendering a TOTP box means a phone factor gets an SMS and the typed
      // digits then fail verification permanently, with no explanation. Say what
      // the account actually has instead.
      const totpFactors = verified.filter((f) => f.factor_type === TOTP);
      if (totpFactors.length === 0 && !emailResult.enabled) {
        setAvailableFactors([]);
        setSelectedFactorId('');
        setOutcome({ kind: 'no-factor', factorTypes: factorTypesOf(factors?.all ?? []) });
        setChecking(false);
        return;
      }

      setAvailableFactors(
        totpFactors.map((factor) => ({ id: factor.id, friendly_name: factor.friendly_name }))
      );
      setSelectedFactorId((current) =>
        totpFactors.some((factor) => factor.id === current) ? current : (totpFactors[0]?.id ?? '')
      );
      setMethodState(totpFactors.length > 0 ? 'totp' : 'email');
      setOutcome({ kind: 'challenge' });
      setChecking(false);
    }

    /*
     * A rejection here is a dropped connection, not a wrong code — and without
     * a `.catch()` it is an unhandled rejection that the 10-second `settle`
     * timer eventually papers over with the wrong cause ("did not complete in
     * time" when the check *failed*, not timed out). Report the fault, and let
     * the timer's `clearTimeout(settle)` stay where the awaits already put it.
     */
    checkAal().catch(() => {
      if (cancelled) return;
      clearTimeout(settle);
      setOutcome({ kind: 'unreadable', detail: 'Could not reach the verification service.' });
      setChecking(false);
    });
    return () => {
      cancelled = true;
      clearTimeout(settle);
    };
  }, [supabase]);

  /*
   * `already-verified` is the only redirect. `no-factor` used to redirect to
   * `/account`, which closed a loop: the guard said `step_up_required`, this
   * page said `no-factor`, `/account` declined to redirect because there was no
   * factor to answer with, and the retry returned here. The guard and this page
   * now ask the same question; the explanation remains on screen.
   */
  useEffect(() => {
    if (!outcome) return;
    if (outcome.kind === 'already-verified') router.replace(destination);
  }, [outcome, destination, router]);

  function setMethod(next: 'totp' | 'email') {
    setMethodState(next);
    setError('');
    setCode('');
    setEmailCode('');
    setUseRecoveryCode(false);
  }

  async function handleRecoverySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const result = await redeemMfaRecoveryCodeAction(recoveryCode);
      if ('error' in result) {
        setError(result.error);
        setRecoveryCode('');
        return;
      }
      // The recovery action removes the verified TOTP factor through the Admin
      // API, which signs out the account's other sessions. Do not pretend this
      // session is AAL2: send the user back through sign-in and enrollment.
      setRecoveryWarning('warning' in result ? (result.warning ?? '') : '');
      setRecoveryReset(true);
    } catch {
      setError('Could not reach the recovery service. Your code is still on screen — try again.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  /**
   * A challenge or verify call can arrive after GoTrue has deleted the session
   * (for example, the session was signed out in another tab). The SDK reports
   * `Auth session missing!` and the form would otherwise keep failing with no
   * way forward. Clear the local cookie and send the user through sign-in,
   * which returns them to the same destination.
   */
  function isSessionLoss(message: string): boolean {
    const text = message.toLowerCase();
    return (
      text.includes('auth session missing') ||
      text.includes('session_not_found') ||
      text.includes('session from session_id claim')
    );
  }

  async function restartSignIn(): Promise<void> {
    try {
      await supabase?.auth.signOut({ scope: 'local' });
    } catch {
      // The local session is already unusable; the redirect is the recovery.
    }
    router.replace(`/login?next=${encodeURIComponent(destination)}`);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    if (submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setError('');

    /*
     * `try/finally`, not early returns. Every await below used to end with its
     * own `setLoading(false)`, so any *rejection* — a dropped connection, a
     * closed tab's fetch, an SDK throw rather than an `{ error }` — skipped the
     * reset and left the button `disabled` with an empty error box. One dropped
     * packet and the page could never submit again without a reload.
     */
    try {
      const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
      if (factorsError || !factors?.all) {
        setError(factorsError?.message || 'Could not load security factors. Please try again.');
        return;
      }

      // Re-read and filter by type here too, not only in the mount gate. The
      // challenge is a POST-shaped action against live state, and this is the
      // branch that actually calls `verify()`.
      const liveTotpFactors = factors.all.filter(
        (f) => f.status === 'verified' && f.factor_type === TOTP
      );
      if (liveTotpFactors.length === 0) {
        setAvailableFactors([]);
        setSelectedFactorId('');
        setError('This account has no authenticator app enrolled. Add one in Account → Settings.');
        return;
      }

      // Use the authenticator the user chose. If it was removed between the
      // mount read and this submit, fall back to one that still exists and update
      // the selector rather than challenging a dead factor forever.
      const totpFactor =
        liveTotpFactors.find((f) => f.id === selectedFactorId) ?? liveTotpFactors[0];
      setAvailableFactors(
        liveTotpFactors.map((factor) => ({
          id: factor.id,
          friendly_name: factor.friendly_name,
        }))
      );
      setSelectedFactorId(totpFactor.id);

      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId: totpFactor.id,
      });

      if (challengeError) {
        if (isSessionLoss(challengeError.message)) {
          await restartSignIn();
          return;
        }
        setError(challengeError.message);
        return;
      }

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: totpFactor.id,
        challengeId: challenge.id,
        code,
      });

      if (verifyError) {
        if (isSessionLoss(verifyError.message)) {
          await restartSignIn();
          return;
        }
        setError(verifyError.message);
        // A mistyped code stays in the box otherwise, so the next attempt
        // re-sends a consumed code with no explanation. Clear it and let the
        // volunteer type fresh.
        setCode('');
      } else {
        // GoTrue writes the upgraded AAL2 session to cookies here, so the gate on
        // the destination reads aal2 === aal2 and lets the page through.
        router.replace(destination);
        router.refresh();
      }
    } catch {
      setError(
        'Could not reach the verification service. Your code is still on screen — try again.'
      );
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  async function handleEmailSend() {
    if (emailSendingRef.current) return;
    emailSendingRef.current = true;
    setEmailSending(true);
    setError('');
    try {
      const result = await sendEmailMfaCodeAction('step_up');
      if ('error' in result) {
        setError(result.error);
        return;
      }
      setEmailSent(true);
      setEmailCode('');
    } catch {
      setError('Could not send the code. Check your connection and try again.');
    } finally {
      emailSendingRef.current = false;
      setEmailSending(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    const normalized = normalizeEmailMfaCode(emailCode);
    if (!isEmailMfaCodeShape(normalized)) {
      setError('Enter the six-digit code from your email.');
      return;
    }
    if (submittingRef.current) return;
    submittingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const result = await verifyEmailMfaCodeAction(normalized);
      if ('error' in result) {
        setError(result.error);
        setEmailCode('');
        return;
      }
      // The proof is a cookie bound to this Supabase session. The destination
      // gate reads it on the server, so refresh rather than keep client state.
      router.replace(destination);
      router.refresh();
    } catch {
      setError('Could not verify the code. Your code is still on screen — try again.');
    } finally {
      submittingRef.current = false;
      setLoading(false);
    }
  }

  function toggleRecoveryMode() {
    if (method !== 'totp') return;
    setUseRecoveryCode((value) => !value);
    setError('');
    setCode('');
    setRecoveryCode('');
  }

  return {
    code,
    loading,
    error,
    checking,
    outcome,
    useRecoveryCode,
    recoveryCode,
    recoveryReset,
    recoveryWarning,
    availableFactors,
    selectedFactorId,
    destination,
    method,
    emailStatus,
    emailSent,
    emailCode,
    emailSending,
    setCode,
    setRecoveryCode,
    setSelectedFactorId,
    setMethod,
    setEmailCode,
    handleRecoverySubmit,
    handleSubmit,
    handleEmailSend,
    handleEmailSubmit,
    toggleRecoveryMode,
  };
}
