'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { updatePasswordAction } from '@/app/account/update-password/actions';
import { useDataPoints } from '@/hooks/useDataPoints';
import { createClient } from '@/lib/supabase';

/**
 * A reset-link check must not own the page forever.
 *
 * Both the session read and the MFA reads cross the network. A rejected call
 * used to leave `sessionReady` or `needsStepUp` at its initial value, which is
 * an infinite spinner; a call that never settles did the same. Ten seconds is
 * the same budget the MFA challenge gate uses.
 */
const RESET_CHECK_TIMEOUT_MS = 10_000;

const SESSION_CHECK_ERROR =
  'We could not check your reset link. Try again, or request a new one from the sign-in page.';

const SECURITY_CHECK_ERROR =
  'We could not check your security settings. You can still set a new password; we will ask for a code if your account needs one.';

export function usePasswordUpdate() {
  const { dataPoints } = useDataPoints('account');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [sessionReady, setSessionReady] = useState(false);
  /**
   * `false` = step-up not required, `true` = required and not yet satisfied,
   * `null` = not yet known. `null` is not `false`: rendering the form before the
   * answer arrives would let a user type a new password into a form that is
   * about to be replaced by a challenge, and their input is lost.
   */
  const [needsStepUp, setNeedsStepUp] = useState<boolean | null>(null);
  /**
   * The session read failed, so the form is already on screen as the fallback.
   * A later MFA result must not replace it and discard typed input; the server
   * action still performs the real step-up check at submit.
   */
  const sessionCheckFailedRef = useRef(false);

  const supabase = useMemo(() => (typeof window !== 'undefined' ? createClient() : null), []);
  const router = useRouter();

  // Supabase sends the user here after exchanging the reset code via the
  // auth callback. By the time this page loads the session is already set.
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    let settled = false;

    const finish = (apply: () => void) => {
      if (cancelled || settled) return;
      settled = true;
      window.clearTimeout(timer);
      apply();
    };

    const fail = () => {
      finish(() => {
        setMessage(SESSION_CHECK_ERROR);
        setStatus('error');
        // Let the form render: the server action still enforces the session.
        // A dead spinner is the one outcome that cannot recover.
        sessionCheckFailedRef.current = true;
        setSessionReady(true);
        setNeedsStepUp(false);
      });
    };

    const timer = window.setTimeout(fail, RESET_CHECK_TIMEOUT_MS);

    supabase.auth
      .getSession()
      .then(({ data: { session }, error }) => {
        /*
         * `error` with no session is a refresh failure, not proof the link was
         * used. Supabase returns `{ session: null, error }` after a rejected
         * token refresh; redirecting to `reset_link_expired` tells a volunteer
         * with a valid link to request a new one. Treat it as the retryable
         * fault and let them try the form; the server still checks the session.
         */
        if (!session && error) {
          fail();
          return;
        }
        finish(() => {
          if (session) {
            setSessionReady(true);
          } else {
            // No session and no refresh fault — the link expired or was used.
            router.replace('/login?error=reset_link_expired');
          }
        });
      })
      .catch(fail);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [supabase, router]);

  /**
   * Step-up gate for the password change itself — UX, not enforcement.
   *
   * Enforcement lives in `updatePasswordAction`, which runs `assertMfaVerified`
   * on the server before writing. This effect exists so the volunteer is
   * directed to the challenge *before* typing a new password into a form that is
   * about to be replaced — typed input lost to a redirect is the thing being
   * prevented, not the write itself.
   *
   * Only *enrolled* accounts are gated, matching the guard: an account with no
   * verified TOTP factor has nothing to check against and must not be told to
   * find an authenticator it never set up. The `?next=` returns here so the
   * volunteer lands back on this form, not on their dashboard.
   *
   * The AAL read comes first and `listFactors()` second, on purpose. AAL here is
   * the cookie snapshot, which can be stale in both directions — so a stale
   * "aal1" sends the volunteer to the challenge unnecessarily (annoying, safe),
   * while a stale "aal2" shows the form and the server action refuses the write
   * with `step_up_required`, which `handleSubmit` turns into the same prompt.
   * Either order fails safe; only one of them fails *kindly* for the common
   * case, which is why the live factor read is the second question, not the
   * first.
   */
  useEffect(() => {
    if (!sessionReady || !supabase) return;
    // The form is already the fallback after a failed session read. Running the
    // gate now could swap it out mid-typing when the slower answer arrives.
    if (sessionCheckFailedRef.current) return;
    let cancelled = false;
    let settled = false;
    let timer = 0;

    const fail = () => {
      if (cancelled || settled) return;
      settled = true;
      window.clearTimeout(timer);
      setMessage(SECURITY_CHECK_ERROR);
      setStatus('error');
      // Fail open only in the UI: `updatePasswordAction` runs the same guard on
      // the server, so a step-up account that reaches submit is still challenged.
      setNeedsStepUp(false);
    };

    timer = window.setTimeout(fail, RESET_CHECK_TIMEOUT_MS);

    (async () => {
      const { data: aal, error: aalError } =
        await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (cancelled || settled) return;
      if (aalError) {
        fail();
        return;
      }
      if (aal?.currentLevel === 'aal2' || aal?.nextLevel !== 'aal2') {
        settled = true;
        window.clearTimeout(timer);
        setNeedsStepUp(false);
        return;
      }
      const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
      if (cancelled || settled) return;
      if (factorsError) {
        fail();
        return;
      }
      settled = true;
      window.clearTimeout(timer);
      setNeedsStepUp(
        Boolean(factors?.all?.some((f) => f.status === 'verified' && f.factor_type === 'totp'))
      );
    })().catch(fail);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [sessionReady, supabase]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (password.length < 8) {
      setMessage('Password must be at least 8 characters.');
      setStatus('error');
      return;
    }

    if (password !== confirm) {
      setMessage('Passwords do not match.');
      setStatus('error');
      return;
    }

    setStatus('loading');
    setMessage('');

    /*
     * The write goes through the server action, not `supabase.auth.updateUser`
     * directly — that call is a `PUT /auth/v1/user` authorised by the access
     * token alone, and an AAL1 session that never rendered this component could
     * always call it. The `reason` on a refusal is what lets this page tell a
     * step-up request from a fault, instead of showing one string for both.
     */
    try {
      const result = await updatePasswordAction(password);
      if (!('error' in result)) {
        setStatus('success');
        return;
      }
      if (result.reason === 'step_up_required') {
        // The cookie said AAL2 and the server disagreed, or the session lost its
        // step-up between the gate effect and the submit. Show the prompt the
        // gate would have shown rather than an error box for a code request.
        setNeedsStepUp(true);
        return;
      }
      setMessage(result.error);
      setStatus('error');
    } catch {
      setMessage('Could not reach the service. Your new password was not saved — try again.');
      setStatus('error');
    }
  };

  return {
    dataPoints,
    password,
    setPassword,
    confirm,
    setConfirm,
    showPassword,
    setShowPassword,
    showConfirm,
    setShowConfirm,
    status,
    message,
    sessionReady,
    needsStepUp,
    handleSubmit,
    goToAccount: () => router.push('/account'),
    goToChallenge: () => router.push('/auth/mfa?next=/account/update-password'),
  };
}
