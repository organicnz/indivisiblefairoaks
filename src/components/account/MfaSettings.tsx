'use client';

import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Mail, Plus, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { EmailMfaDialog } from '@/components/account/EmailMfaDialog';
import { MfaEnrollmentDialog } from '@/components/account/MfaEnrollmentDialog';
import { MfaPanelHeader } from '@/components/account/MfaPanelHeader';
import { MfaPanelLoading } from '@/components/account/MfaPanelLoading';
import { MfaRecoveryCodesDialog } from '@/components/account/MfaRecoveryCodesDialog';
import {
  type Factor,
  nextFactorLabel,
  totpSecretFromUri,
} from '@/components/account/mfa-settings-helpers';
import { ConfirmAction } from '@/components/admin/ConfirmAction';
import { Button } from '@/components/ui/Button';
import { DataPoint } from '@/components/ui/DataPoint';
import { SITE_NAME } from '@/config/site';
import {
  disableEmailMfaAction,
  getEmailMfaStatusAction,
  sendEmailMfaCodeAction,
  verifyEmailMfaCodeAction,
} from '@/lib/actions/email-mfa';
import {
  generateMfaRecoveryCodesAction,
  getMfaRecoveryCodeStatusAction,
} from '@/lib/actions/mfa-recovery';
import { unenrollMfaFactorAction } from '@/lib/actions/settings';
import { getTotpEnrollmentUri } from '@/lib/mfa';
import { recoveryCodesText } from '@/lib/mfa-recovery';
import { reportBoundaryError } from '@/lib/report-boundary-error';
import { createClient } from '@/lib/supabase';

type MfaSettingsProps = {
  autoEnroll?: boolean;
  returnTo?: string;
  /**
   * True for administrators. The policy is mandatory for them and optional for
   * every other account; the server action enforces the same invariant, so this
   * prop is the explanation rather than the lock.
   */
  required?: boolean;
};

/**
 * The MFA panel is the only consumer of TanStack Query. Its provider used to
 * live in the root layout, which put the query runtime and client on every
 * public page. Scope it here so the cost is paid only when this panel mounts.
 */
export function MfaSettings(props: MfaSettingsProps = {}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60 * 1000,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <MfaSettingsContent {...props} />
    </QueryClientProvider>
  );
}

function MfaSettingsContent({
  autoEnroll = false,
  returnTo = '/account?tab=settings',
  required = false,
}: MfaSettingsProps = {}) {
  const router = useRouter();
  const [enrolling, setEnrolling] = useState(false);
  const [startingEnrollment, setStartingEnrollment] = useState(false);
  const [removingFactorId, setRemovingFactorId] = useState('');
  const [totpUri, setTotpUri] = useState('');
  const totpSecret = totpSecretFromUri(totpUri);
  const [verifyCode, setVerifyCode] = useState('');
  const [factorId, setFactorId] = useState('');
  // Two owners, because two surfaces render them. `panelError` belongs to this
  // panel (a refused removal, a setup that could not start);
  // `enrollmentError` belongs to the modal, which is portalled above an overlay.
  // One shared string meant a boolean decided which surface was allowed to show
  // it — the coupling that produced the original bug, where the dialog received
  // the message and the panel rendered it behind the overlay.
  const [panelError, setPanelError] = useState('');
  const [errorReason, setErrorReason] = useState<string | null>(null);
  const [enrollmentError, setEnrollmentError] = useState('');
  const [success, setSuccess] = useState('');
  const [showManualEntry, setShowManualEntry] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [verifying, setVerifying] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const recoveryBusyRef = useRef(false);
  const [recoveryError, setRecoveryError] = useState('');
  const [recoveryCopyState, setRecoveryCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [recoveryDownloadState, setRecoveryDownloadState] = useState<
    'idle' | 'downloaded' | 'failed'
  >('idle');
  const [recoverySaveError, setRecoverySaveError] = useState('');
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [emailCode, setEmailCode] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailVerifying, setEmailVerifying] = useState(false);
  const [emailError, setEmailError] = useState('');
  const [emailRemoving, setEmailRemoving] = useState(false);
  const emailSendRef = useRef(false);
  const emailVerifyRef = useRef(false);
  const emailRemoveRef = useRef(false);
  const autoEnrollmentStarted = useRef(false);
  // These two locks are refs, not state. Two clicks can land in the same commit,
  // before the first `setState` has rendered the disabled control; a state-only
  // guard would let the second call through and issue a second enroll/remove.
  const enrollmentStartRef = useRef(false);
  const removalRef = useRef(false);
  // Each enrollment gets an attempt number. Cancel records the attempt it
  // cancelled, and a verification compares against the number it started under
  // — a plain "cancelled" boolean was reset by the next enrollment, so a stale
  // verify could land in the new dialog and close it with the old factor's
  // success.
  const enrollmentAttemptRef = useRef(0);
  const cancelledAttemptRef = useRef(-1);
  // Which attempt is verifying, not merely whether one is. A verify can hang;
  // blocking every later enrollment on it left Enable disabled until reload,
  // and a shared boolean let an older attempt's `finally` unlock a newer one.
  const verifyingAttemptRef = useRef<number | null>(null);
  const removalSuccessRef = useRef<HTMLDivElement>(null);
  const announcedRemovalRef = useRef<string | null>(null);

  const supabase = createClient();
  const queryClient = useQueryClient();

  const {
    data: factors = [],
    isLoading,
    isError: factorsErrorState,
    error: factorsError,
    refetch: refetchFactors,
  } = useQuery({
    queryKey: ['mfa-factors'],
    // A failed read must be visible, not retried into a longer blank state.
    // The panel renders an explicit error with a Try again button.
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      return data.all || [];
    },
  });

  const verified = (factors as Factor[]).filter(
    (f) => f.status === 'verified' && f.factor_type === 'totp'
  );
  const hasVerifiedTotp = verified.length > 0;

  const {
    data: emailStatus,
    isLoading: emailStatusLoading,
    error: emailStatusError,
    refetch: refetchEmailStatus,
  } = useQuery({
    queryKey: ['email-mfa-status'],
    retry: false,
    queryFn: async () => {
      const result = await getEmailMfaStatusAction();
      if ('error' in result) throw new Error(result.error);
      return result;
    },
  });

  const emailEnabled = emailStatus?.enabled === true;
  const hasSecondFactor = hasVerifiedTotp || emailEnabled;

  const {
    data: recoveryStatus,
    error: recoveryStatusError,
    refetch: refetchRecoveryStatus,
  } = useQuery({
    queryKey: ['mfa-recovery-codes'],
    queryFn: async () => {
      const result = await getMfaRecoveryCodeStatusAction();
      if ('error' in result) throw new Error(result.error);
      return result;
    },
    enabled: !isLoading && hasVerifiedTotp,
  });

  async function startEnrollment() {
    if (enrollmentStartRef.current || removalRef.current) return;
    enrollmentStartRef.current = true;
    setStartingEnrollment(true);
    enrollmentAttemptRef.current += 1;
    const attempt = enrollmentAttemptRef.current;
    try {
      setPanelError('');
      setEnrollmentError('');
      // A previous attempt may still be verifying; its own `finally` will not
      // touch this attempt's state because the ref is keyed by attempt.
      setVerifying(false);
      // A step-up link belongs to a removal refusal, not to an enrollment
      // error. Without this, a failed enroll after a refused removal would
      // show the link under the wrong message.
      setErrorReason(null);
      setSuccess('');
      setVerifyCode('');
      setShowManualEntry(false);
      setCopyState('idle');

      // Clear a stale unverified factor first. Supabase allows only one
      // in-progress enrollment per user, so a second `enroll()` without this
      // fails with "A factor with this type already exists" — and the panel used
      // to report that as a generic enrollment error. Read the list fresh: a
      // just-cancelled cleanup's refetch may still be in flight, and trusting
      // that cached array is exactly how the retry hit the error the cleanup was
      // meant to prevent.
      // Only a TOTP enrollment is this panel's to clear. `all` also holds phone
      // and webauthn factors, and an in-progress phone factor created elsewhere
      // is not a stale setup for this flow — deleting it would be a surprise the
      // user cannot undo.
      const { data: freshFactors, error: freshFactorsError } =
        await supabase.auth.mfa.listFactors();
      if (freshFactorsError || !freshFactors?.all) {
        setPanelError(
          'Could not check existing authenticators. Check your connection and try again.'
        );
        return;
      }
      const existingUnverified = freshFactors.all.find(
        (f) => f.status === 'unverified' && f.factor_type === 'totp'
      );
      if (existingUnverified) {
        const { error: clearError } = await supabase.auth.mfa.unenroll({
          factorId: existingUnverified.id,
        });
        // The just-cancelled dialog's removal may still be in flight. If it won
        // the race, this one answers "factor not found" — that is the cleanup
        // succeeding, not a reason to abort the retry.
        const alreadyGone =
          clearError?.code === 'factor_not_found' ||
          /factor not found/i.test(clearError?.message ?? '');
        if (clearError && !alreadyGone) {
          setPanelError(
            'A previous setup was left unfinished and could not be cleared. Try again in a moment.'
          );
          return;
        }
        await queryClient.invalidateQueries({ queryKey: ['mfa-factors'] });
      }

      setEnrolling(true);
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        // From `site.ts`, not a literal. The issuer is the label every user sees
        // in their authenticator app; the hardcoded short form meant the app
        // disagreed with the site's own name, and nothing detected that.
        issuer: SITE_NAME,
        // A friendly name is what distinguishes two factors on this panel. With
        // more than one enrolled, "Default" twice is not a distinction.
        friendlyName: nextFactorLabel(factors || []),
      });

      if (error) {
        setPanelError(error.message);
        setEnrolling(false);
      } else if (data) {
        // Cancel can land while `enroll()` is still in flight, before a factor id
        // exists to clean up in `closeDialog`. Without this branch the response
        // arrives after the dialog is gone, the unverified factor stays in the
        // database, and the next Enable fails with "a factor with this type
        // already exists" until a reload clears it.
        if (cancelledAttemptRef.current === attempt) {
          const { error: cleanupError } = await supabase.auth.mfa.unenroll({ factorId: data.id });
          await queryClient.invalidateQueries({ queryKey: ['mfa-factors'] });
          if (cleanupError) {
            setPanelError(
              'Cancel could not remove the unfinished authenticator setup. Try again in a moment.'
            );
          }
          return;
        }
        const uri = getTotpEnrollmentUri(data.totp);
        if (!uri) {
          setPanelError('The authenticator enrollment URI was missing. Please try again.');
          setEnrolling(false);
          return;
        }
        setFactorId(data.id);
        setTotpUri(uri);
      }
    } catch (err) {
      reportBoundaryError(err);
      setPanelError('An unexpected error occurred. Please try again.');
      setEnrolling(false);
    } finally {
      enrollmentStartRef.current = false;
      setStartingEnrollment(false);
    }
  }

  // An Effect Event sees the latest factors/supabase without making the
  // auto-start effect rerun whenever the enrollment callback is recreated.
  const autoStartEnrollment = useEffectEvent(() => {
    void startEnrollment();
  });

  function closeEmailDialog() {
    setEmailDialogOpen(false);
    setEmailSent(false);
    setEmailCode('');
    setEmailError('');
    setEmailSending(false);
    setEmailVerifying(false);
  }

  async function startEmailEnrollment() {
    if (
      emailSendRef.current ||
      emailRemoveRef.current ||
      enrollmentStartRef.current ||
      removalRef.current
    ) {
      return;
    }
    emailSendRef.current = true;
    setEmailSending(true);
    setEmailDialogOpen(true);
    setEmailSent(false);
    setEmailCode('');
    setEmailError('');
    setPanelError('');
    setErrorReason(null);
    setSuccess('');
    try {
      const result = await sendEmailMfaCodeAction('enroll');
      if ('error' in result) {
        setEmailDialogOpen(false);
        setPanelError(result.error);
        setErrorReason(result.reason ?? null);
        return;
      }
      setEmailSent(true);
    } catch {
      setEmailDialogOpen(false);
      setPanelError('Could not send the code. Check your connection and try again.');
      setErrorReason(null);
    } finally {
      emailSendRef.current = false;
      setEmailSending(false);
    }
  }

  async function sendEmailCode() {
    if (emailSendRef.current) return;
    emailSendRef.current = true;
    setEmailSending(true);
    setEmailError('');
    try {
      const result = await sendEmailMfaCodeAction('enroll');
      if ('error' in result) {
        setEmailError(result.error);
        return;
      }
      setEmailSent(true);
      setEmailCode('');
    } catch {
      setEmailError('Could not send the code. Check your connection and try again.');
    } finally {
      emailSendRef.current = false;
      setEmailSending(false);
    }
  }

  async function verifyEmailEnrollment() {
    if (emailVerifyRef.current || emailCode.length < 6) return;
    emailVerifyRef.current = true;
    setEmailVerifying(true);
    setEmailError('');
    try {
      const result = await verifyEmailMfaCodeAction(emailCode);
      if ('error' in result) {
        setEmailError(result.error);
        setEmailCode('');
        return;
      }
      setEmailDialogOpen(false);
      setEmailSent(false);
      setEmailCode('');
      setSuccess('Email codes enabled.');
      await queryClient.invalidateQueries({ queryKey: ['email-mfa-status'] });
      await refetchEmailStatus();
    } catch {
      setEmailError('Could not verify the code. Check your connection and try again.');
    } finally {
      emailVerifyRef.current = false;
      setEmailVerifying(false);
    }
  }

  async function disableEmailMfa() {
    if (emailRemoveRef.current) return;
    emailRemoveRef.current = true;
    setEmailRemoving(true);
    setPanelError('');
    setErrorReason(null);
    setSuccess('');
    try {
      const result = await disableEmailMfaAction();
      if ('error' in result) {
        setPanelError(result.error);
        setErrorReason(result.reason ?? null);
        return;
      }
      setSuccess('Email codes turned off.');
      await queryClient.invalidateQueries({ queryKey: ['email-mfa-status'] });
      await refetchEmailStatus();
    } catch {
      setPanelError('Could not turn off email codes. Try again in a moment.');
      setErrorReason(null);
    } finally {
      emailRemoveRef.current = false;
      setEmailRemoving(false);
    }
  }

  useEffect(() => {
    if (
      !autoEnroll ||
      isLoading ||
      emailStatusLoading ||
      emailStatusError ||
      autoEnrollmentStarted.current ||
      hasSecondFactor
    ) {
      return;
    }
    autoEnrollmentStarted.current = true;
    autoStartEnrollment();
  }, [autoEnroll, hasSecondFactor, isLoading, emailStatusLoading, emailStatusError]);

  function closeDialog() {
    cancelledAttemptRef.current = enrollmentAttemptRef.current;
    setEnrolling(false);
    setTotpUri('');
    setVerifyCode('');
    setShowManualEntry(false);
    setCopyState('idle');
    // The modal owns `enrollmentError`, so cancelling clears the sentence it was
    // showing. `panelError` belongs to a different action (a refused removal or
    // a setup that never opened) and is left alone.
    setEnrollmentError('');
    // Abandoning the dialog leaves an unverified factor in the database holding
    // the only way into this account until someone clears it. Clearing it here
    // means "Cancel" means what it says. `startEnrollment` also clears one, so
    // this is belt and braces rather than the only path.
    const closingFactorId = factorId;
    const closingAttempt = enrollmentAttemptRef.current;
    setFactorId('');
    if (!closingFactorId) return;
    void (async () => {
      // Say the removal failed before touching the network again: a slow
      // refetch must not delay the one message that explains the bad state.
      // A late failure from attempt A must not write its warning into attempt
      // B's dialog; the attempt number says whose problem this is.
      const reportFailure = () => {
        if (enrollmentAttemptRef.current === closingAttempt) {
          setPanelError(
            'Cancel could not remove the unfinished authenticator setup. Try again in a moment.'
          );
        }
      };
      try {
        const { error } = await supabase.auth.mfa.unenroll({ factorId: closingFactorId });
        if (error) reportFailure();
      } catch {
        reportFailure();
      }
      // The failed removal leaves an unverified factor behind. The next Enable
      // reads a fresh list before deciding what to clear, but refreshing the
      // query keeps the panel's own view honest too.
      await queryClient.invalidateQueries({ queryKey: ['mfa-factors'] });
    })();
  }

  async function copyTotpSecret() {
    try {
      await navigator.clipboard.writeText(totpSecret);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  async function verifyEnrollment() {
    // The dialog's guard reads the `verifying` prop, which is one render
    // behind: two submits in the same task both saw `false`. The ref is the
    // lock that makes the single-flight claim true for the click path as well
    // as the implicit form submission. It is keyed by attempt so a newer
    // enrollment is not blocked, or unlocked, by an older pending verify.
    const attempt = enrollmentAttemptRef.current;
    if (verifyingAttemptRef.current === attempt) return;
    verifyingAttemptRef.current = attempt;
    setEnrollmentError('');
    setSuccess('');
    setVerifying(true);
    // A second authenticator is a backup device, not a new recovery set.
    // Replacing the existing codes here would silently invalidate the sheet
    // the user already saved.
    const addingAdditionalFactor = verified.length > 0;
    const attemptedFactorId = factorId;
    const cancelled = () => cancelledAttemptRef.current === attempt;
    try {
      const { data, error } = await supabase.auth.mfa.challenge({ factorId });
      if (error) {
        if (!cancelled()) setEnrollmentError(error.message);
        return;
      }

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: data.id,
        code: verifyCode,
      });

      if (verifyError) {
        if (!cancelled()) setEnrollmentError(verifyError.message);
      } else if (cancelled()) {
        // The dialog closed while this request was in flight. Cancel already
        // asked to remove the factor, but that request can lose the race with
        // this one; issuing the removal again after the successful verify makes
        // the final state match the volunteer's decision either way. If this
        // second removal also fails, the account is left with 2FA on while the
        // volunteer believes they cancelled: say so, and leave the verified row
        // visible so it can be removed by hand.
        const cleanupGuidance =
          required && !addingAdditionalFactor
            ? 'The authenticator was enabled after you cancelled and could not be removed automatically. It is now your only authenticator, so add another one before removing it.'
            : 'The authenticator was enabled after you cancelled and could not be removed automatically. Remove it below.';
        try {
          const { error: cleanupError } = await supabase.auth.mfa.unenroll({
            factorId: attemptedFactorId,
          });
          if (cleanupError) setPanelError(cleanupGuidance);
        } catch {
          // A thrown network failure is the same outcome as a returned error:
          // the factor may still be enabled. Do not let it fall into the outer
          // catch, which deliberately stays silent for a cancelled attempt.
          setPanelError(cleanupGuidance);
        } finally {
          // Reconcile in every outcome, so the visible list matches whatever
          // the second removal actually did.
          await queryClient.invalidateQueries({ queryKey: ['mfa-factors'] });
        }
      } else {
        setSuccess('2FA enabled successfully!');
        setEnrolling(false);
        setTotpUri('');
        setFactorId('');
        await queryClient.invalidateQueries({ queryKey: ['mfa-factors'] });

        // The first authenticator leaves the account one lost phone away from
        // a lockout, so issue the recovery set while the session is still AAL2
        // and before any auto-redirect back to the admin surface. Adding a
        // second authenticator keeps the existing set; if the status has not
        // loaded, do not replace a set we cannot see — the panel will refetch
        // and offer Generate if there are none.
        const shouldGenerate = !addingAdditionalFactor || recoveryStatus?.total === 0;
        if (shouldGenerate) {
          await generateAndShowRecoveryCodes();
        } else {
          await refetchRecoveryStatus();
        }
      }
    } catch (err) {
      // The verification path used to have no `catch`, so a dropped connection
      // rejected an unhandled promise, `verifying` stayed true, and the button
      // was disabled for the rest of the session — with the panel's own error
      // box empty, so there was nothing to explain it.
      reportBoundaryError(err);
      if (!cancelled()) {
        setEnrollmentError(
          'Could not reach the verification service. Check your connection and try again.'
        );
      }
    } finally {
      if (verifyingAttemptRef.current === attempt) {
        verifyingAttemptRef.current = null;
        setVerifying(false);
      }
    }
  }

  /*
   * Removal of a *verified* factor goes through the server action, not
   * `supabase.auth.mfa.unenroll` directly. That call is authorised by the
   * session alone, so an AAL1 session holding only a stolen password could
   * permanently remove the account's 2FA — and unlike a password rotation the
   * victim cannot undo it.
   *
   * Clearing an *unverified* factor stays client-side (`startEnrollment`'s
   * cleanup, the dialog-cancel path): an unverified factor is not a way in, so
   * removing one cannot reduce the account's security.
   */
  async function unenrollFactor(id: string) {
    if (removalRef.current || enrollmentStartRef.current) return;
    removalRef.current = true;
    setRemovingFactorId(id);
    setPanelError('');
    setErrorReason(null);
    setSuccess('');
    try {
      const result = await unenrollMfaFactorAction(id);
      if ('error' in result) {
        setPanelError(result.error);
        setErrorReason(result.reason ?? null);
      } else {
        setSuccess('Authenticator removed.');
      }
    } catch {
      setPanelError('Could not reach the service. Nothing was removed — try again.');
      setErrorReason(null);
    } finally {
      removalRef.current = false;
      setRemovingFactorId('');
      // Reconcile in every outcome, not only success. A factor removed in
      // another tab makes this request fail with "factor not found", and
      // without a refetch that dead row stays on screen and every retry fails
      // the same way. The error still explains what happened; the list stops
      // lying about what exists.
      void queryClient.invalidateQueries({ queryKey: ['mfa-factors'] });
    }
  }

  async function generateAndShowRecoveryCodes() {
    // The lock lives here, not only in `issueRecoveryCodes`: the first-factor
    // verification calls this directly, and a Generate click while that call is
    // still in flight would run two replace transactions.
    if (recoveryBusyRef.current) return;
    recoveryBusyRef.current = true;
    setRecoveryBusy(true);
    setRecoveryError('');
    try {
      const result = await generateMfaRecoveryCodesAction();
      if ('error' in result) {
        setRecoveryError(result.error);
        return;
      }
      setRecoveryCodes(result.codes);
      setRecoveryCopyState('idle');
      setRecoveryDownloadState('idle');
      setRecoverySaveError('');
      await refetchRecoveryStatus();
    } catch {
      setRecoveryError('Could not generate recovery codes. Check your connection and try again.');
    } finally {
      recoveryBusyRef.current = false;
      setRecoveryBusy(false);
    }
  }

  async function issueRecoveryCodes() {
    await generateAndShowRecoveryCodes();
  }

  function continueToDestination() {
    if (!autoEnroll) return;
    router.push(returnTo);
    router.refresh();
  }

  function finishRecoveryDialog() {
    setRecoveryCodes([]);
    setRecoveryCopyState('idle');
    setRecoveryDownloadState('idle');
    setRecoverySaveError('');
    continueToDestination();
  }

  async function copyRecoveryCodes() {
    try {
      await navigator.clipboard.writeText(recoveryCodesText(recoveryCodes));
      setRecoveryCopyState('copied');
      setRecoverySaveError('');
    } catch {
      setRecoveryCopyState('failed');
      setRecoverySaveError(
        'Copying was blocked. Select the codes and save them by hand, or download them instead.'
      );
    }
  }

  function downloadRecoveryCodes() {
    try {
      const blob = new Blob([recoveryCodesText(recoveryCodes)], {
        type: 'text/plain;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'mfa-recovery-codes.txt';
      document.body.appendChild(link);
      link.click();
      link.remove();
      // Revoke after the browser has had a turn to start the download.
      setTimeout(() => URL.revokeObjectURL(url), 0);
      setRecoveryDownloadState('downloaded');
      setRecoverySaveError('');
    } catch {
      setRecoveryDownloadState('failed');
      setRecoverySaveError('The download could not be started. Use copy or print instead.');
    }
  }

  function printRecoveryCodes() {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      setRecoverySaveError('The print window was blocked. Use copy or download instead.');
      return;
    }

    try {
      const doc = printWindow.document;
      doc.title = 'Recovery codes';
      const heading = doc.createElement('h1');
      heading.textContent = 'Two-factor recovery codes';
      const instructions = doc.createElement('p');
      instructions.textContent =
        'Keep this sheet somewhere separate from your authenticator. Each code works once and resets your authenticator setup.';
      const codes = doc.createElement('pre');
      codes.style.fontSize = '16px';
      codes.style.lineHeight = '1.8';
      codes.textContent = recoveryCodesText(recoveryCodes);
      doc.body.replaceChildren(heading, instructions, codes);
      printWindow.focus();
      printWindow.print();
      setRecoverySaveError('');
    } catch {
      printWindow.close();
      setRecoverySaveError('The print window could not be prepared. Use copy or download instead.');
    }
  }

  const recoveryLocked = recoveryBusy || recoveryCodes.length > 0;

  // A successful removal unmounts the row the focus was on. The status region is
  // the only thing left that describes what happened, so it takes focus; without
  // it a keyboard user lands on `body` and the announcement is the only cue.
  useEffect(() => {
    if (success !== 'Authenticator removed.') {
      announcedRemovalRef.current = null;
      return;
    }
    // Announce each outcome once. A removal can settle while the recovery sheet
    // is open; focusing then would move focus into content Radix has hidden, and
    // waiting for the sheet to close would steal focus from the control Radix
    // restores to. The live region still announces it either way.
    if (announcedRemovalRef.current === success) return;
    announcedRemovalRef.current = success;
    // Removal is slow enough that the volunteer can move to another control
    // before it settles. Focus the status only when focus was lost with the
    // removed row (`body`), not when it now sits on a control they chose.
    const active = document.activeElement;
    const focusWasLost = !active || active === document.body;
    if (focusWasLost && recoveryCodes.length === 0 && !enrolling) {
      removalSuccessRef.current?.focus();
    }
  }, [success, recoveryCodes.length, enrolling]);

  if (isLoading) return <MfaPanelLoading required={required} />;

  // A failed factor query used to be indistinguishable from "no factors": the
  // empty list rendered the Enable button, and an administrator could be sent
  // into a second enrollment while the first was still active. Keep the panel
  // visible and say the read failed; a retry is the only safe action because
  // the local list is unknown, not empty.
  if (factorsErrorState) {
    const detail =
      process.env.NODE_ENV !== 'production' && factorsError instanceof Error
        ? factorsError.message
        : '';
    return (
      <section
        role="alert"
        data-testid="mfa-settings-load-error"
        className="civic-panel mt-12 overflow-hidden p-8"
      >
        <MfaPanelHeader required={required} active={false} />
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-accent-red dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400">
          <div className="flex items-start gap-3">
            <ShieldAlert size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold">Could not load your two-factor settings</p>
              <p className="mt-1 text-xs font-medium leading-relaxed">
                Your authenticators were not changed. Check your connection and try again.
              </p>
              {detail ? (
                <p className="mt-2 break-words font-mono text-[11px] leading-relaxed">{detail}</p>
              ) : null}
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            className="mt-4"
            onClick={() => void refetchFactors()}
          >
            Try again
          </Button>
        </div>
      </section>
    );
  }

  const otherTypes = (factors as Factor[]).filter(
    (f) => f.status === 'verified' && f.factor_type !== 'totp'
  );
  const activeFactor = verified[0];

  return (
    <div className="civic-panel mt-12 overflow-hidden p-8">
      <MfaPanelHeader required={required} active={Boolean(activeFactor) || emailEnabled} />

      <div className="space-y-6">
        {/*
          Every enrolled factor gets its own row with its own removal, and the
          count is stated. Two factors is the recovery path: a volunteer who
          loses one phone can still get in with the other. The previous version
          read `factors.find(status === 'verified')` and offered a single
          "Disable 2FA", which made a second factor impossible to add and meant
          losing the only one locked the account out entirely — the only exit was
          a dashboard reset.
        */}
        {verified.length > 0 && (
          <div className="p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-100 dark:border-emerald-800/60 rounded-2xl">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
              <p className="text-xs font-black text-emerald-800 dark:text-emerald-400 uppercase tracking-widest">
                {verified.length === 1 ? (
                  <DataPoint as="span" name="account.mfa.active_single">
                    2FA is currently active
                  </DataPoint>
                ) : (
                  `2FA is active on ${verified.length} authenticators`
                )}
              </p>
            </div>

            <ul className="space-y-2">
              {verified.map((factor) => (
                <li
                  key={factor.id}
                  className="flex items-center justify-between gap-3 bg-white/70 dark:bg-white/5 rounded-xl px-3 py-2.5"
                >
                  <span className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200 min-w-0">
                    <ShieldCheck size={14} aria-hidden="true" className="shrink-0" />
                    <span className="truncate">{factor.friendly_name || 'Authenticator app'}</span>
                  </span>
                  {required && verified.length === 1 && !emailEnabled ? (
                    <span className="text-[10px] font-black uppercase tracking-widest text-emerald-700/70 dark:text-emerald-400/70">
                      Required
                    </span>
                  ) : (
                    <ConfirmAction
                      busy={removingFactorId !== ''}
                      label={`Remove ${factor.friendly_name || 'this authenticator'}`}
                      message={
                        verified.length === 1
                          ? 'Removing your only authenticator locks you out if you lose this device. Continue?'
                          : 'You will still be able to sign in with your other authenticator. Remove this one?'
                      }
                      confirmLabel="Remove"
                      danger
                      idleClassName="text-[10px] font-black text-rose-500 uppercase tracking-widest hover:underline inline-flex items-center gap-1.5"
                      onConfirm={() => void unenrollFactor(factor.id)}
                    >
                      <Trash2 size={12} aria-hidden="true" />
                      Remove
                    </ConfirmAction>
                  )}
                </li>
              ))}
            </ul>

            {/*
              The advice is conditional. With one factor, adding a second is the
              difference between "I lost my phone" and "I am locked out".
            */}
            <p className="mt-4 text-[11px] font-medium text-emerald-900/80 dark:text-emerald-300/80">
              {required
                ? emailEnabled
                  ? 'Administrator accounts must keep at least one second factor. Email codes are on, so you can remove this authenticator.'
                  : 'Administrator accounts must keep at least one second factor. Add another authenticator or email codes before removing this one.'
                : verified.length === 1
                  ? 'Add a second authenticator — a phone you no longer carry, say — so losing this one does not lock you out. If you lose every authenticator, use a recovery code to reset the setup and enroll again.'
                  : 'You can sign in with any of the authenticators above, or use a recovery code if you lose all of them.'}
            </p>
          </div>
        )}

        <div
          className={`rounded-2xl border p-4 ${emailEnabled ? 'border-sky-200 bg-sky-50 dark:border-sky-800/60 dark:bg-sky-950/30' : 'border-border bg-surface-muted'}`}
        >
          <div className="flex items-start gap-3">
            <Mail
              size={18}
              aria-hidden="true"
              className="mt-0.5 shrink-0 text-primary dark:text-primary-on-dark"
            />
            <div className="min-w-0 flex-1">
              <h4 className="text-xs font-black text-foreground uppercase tracking-widest">
                Email codes
              </h4>
              {emailStatusError ? (
                <div role="alert" className="mt-2 text-xs font-medium text-accent-red">
                  <p>Could not check your email codes. Your setting was not changed.</p>
                  <Button
                    type="button"
                    variant="secondary"
                    className="mt-3"
                    onClick={() => void refetchEmailStatus()}
                  >
                    Try again
                  </Button>
                </div>
              ) : emailStatusLoading ? (
                <p className="mt-2 text-xs font-medium text-muted-foreground">
                  Checking email codes…
                </p>
              ) : emailEnabled ? (
                <>
                  <p className="mt-2 text-xs font-medium leading-relaxed text-muted-foreground">
                    On. A six-digit code is sent to{' '}
                    <strong className="text-foreground">{emailStatus?.email}</strong> when you sign
                    in from a new session.
                  </p>
                  <p className="mt-2 text-[11px] font-medium leading-relaxed text-muted-foreground">
                    An authenticator app is stronger because it does not depend on your inbox. Keep
                    one if you can.
                  </p>
                  <div className="mt-3">
                    {required && !hasVerifiedTotp ? (
                      <p className="text-[10px] font-black uppercase tracking-widest text-emerald-700/70 dark:text-emerald-400/70">
                        Required — add an authenticator app before turning this off.
                      </p>
                    ) : (
                      <ConfirmAction
                        busy={emailRemoving}
                        label="Turn off email codes"
                        message={
                          required
                            ? 'Administrator accounts must keep at least one second factor. The authenticator stays on. Continue?'
                            : 'You will no longer be asked for a code sent to this inbox. Continue?'
                        }
                        confirmLabel="Turn off"
                        danger
                        idleClassName="text-[10px] font-black text-rose-500 uppercase tracking-widest hover:underline inline-flex items-center gap-1.5"
                        onConfirm={() => void disableEmailMfa()}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                        Turn off email codes
                      </ConfirmAction>
                    )}
                  </div>
                </>
              ) : emailStatus?.stale ? (
                <>
                  <p className="mt-2 text-xs font-medium leading-relaxed text-muted-foreground">
                    Your account email changed, so the old email code setting is off. Enable it
                    again for the new address.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    className="mt-3"
                    onClick={() => void startEmailEnrollment()}
                    disabled={emailSending || emailRemoving}
                  >
                    {emailSending ? 'Sending code...' : 'Enable email codes again'}
                  </Button>
                </>
              ) : (
                <>
                  <p className="mt-2 text-xs font-medium leading-relaxed text-muted-foreground">
                    Get a six-digit code in your inbox when you sign in. This is easier than an
                    authenticator app, but your inbox is a single point of failure.
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    className="mt-3"
                    onClick={() => void startEmailEnrollment()}
                    disabled={emailSending || emailRemoving}
                  >
                    {emailSending ? 'Sending code...' : 'Enable email codes'}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        {otherTypes.length > 0 && (
          <div
            role="status"
            className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-2xl flex items-start gap-3"
          >
            <ShieldAlert
              size={18}
              aria-hidden="true"
              className="text-amber-600 dark:text-amber-400 shrink-0 mt-0.5"
            />
            <p className="text-xs font-medium text-amber-900 dark:text-amber-200">
              This account also has a{' '}
              <strong>{[...new Set(otherTypes.map((f) => f.factor_type))].join(', ')}</strong>{' '}
              factor enrolled. This site can ask for an authenticator app or email code, not that
              factor.
            </p>
          </div>
        )}

        {hasVerifiedTotp && (
          <div className="p-4 bg-surface-muted border border-border rounded-2xl">
            <div className="flex items-start gap-3">
              <KeyRound
                size={18}
                aria-hidden="true"
                className="text-primary dark:text-primary-on-dark shrink-0 mt-0.5"
              />
              <div className="min-w-0 flex-1">
                <h4 className="text-xs font-black text-foreground uppercase tracking-widest">
                  Recovery codes
                </h4>
                <p className="mt-2 text-xs text-muted-foreground font-medium leading-relaxed">
                  Use one code if you lose every authenticator. Each code works once and resets your
                  authenticator setup, so you must enroll a new one afterwards.
                </p>
                <p className="mt-2 text-[10px] font-bold text-muted-foreground uppercase tracking-widest">
                  {recoveryStatusError
                    ? 'Could not check saved recovery codes.'
                    : recoveryStatus
                      ? recoveryStatus.total > 0
                        ? `${recoveryStatus.remaining} of ${recoveryStatus.total} codes unused`
                        : 'No recovery codes generated yet'
                      : 'Checking saved recovery codes...'}
                </p>
                {recoveryError && (
                  <p role="alert" className="mt-2 text-xs font-medium text-accent-red">
                    {recoveryError}
                  </p>
                )}
                <div className="mt-3">
                  {recoveryStatus && recoveryStatus.total > 0 ? (
                    <ConfirmAction
                      // The sheet is modal. Keep the control busy until it closes,
                      // or the focus-restore effect would pull focus out of the
                      // dialog and back to a button behind the overlay.
                      busy={recoveryLocked}
                      label="Replace recovery codes"
                      message="Replacing the set makes every unused recovery code stop working. Continue?"
                      confirmLabel="Replace"
                      danger
                      idleClassName="text-[10px] font-black text-primary dark:text-primary-on-dark uppercase tracking-widest hover:underline inline-flex items-center gap-1.5"
                      onConfirm={() => void issueRecoveryCodes()}
                    >
                      <KeyRound size={12} aria-hidden="true" />
                      Replace recovery codes
                    </ConfirmAction>
                  ) : (
                    <Button
                      onClick={() => void issueRecoveryCodes()}
                      variant="secondary"
                      disabled={recoveryLocked}
                    >
                      {recoveryBusy ? 'Generating...' : 'Generate recovery codes'}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeFactor ? (
          <Button
            onClick={startEnrollment}
            variant="secondary"
            disabled={startingEnrollment || Boolean(removingFactorId)}
          >
            <Plus size={16} className="mr-2" aria-hidden="true" />
            <DataPoint as="span" name="account.mfa.btn_add_another">
              Add another authenticator
            </DataPoint>
          </Button>
        ) : emailEnabled ? (
          <>
            <p className="text-sm text-muted-foreground font-medium leading-relaxed">
              Email codes are on. Add an authenticator app if you want a stronger second factor that
              does not depend on your inbox.
            </p>
            <Button
              onClick={startEnrollment}
              variant="secondary"
              disabled={startingEnrollment || Boolean(removingFactorId)}
            >
              <Plus size={16} className="mr-2" aria-hidden="true" />
              Add an authenticator app
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground font-medium leading-relaxed">
              {required
                ? 'Administrator accounts must use two-factor authentication. Set up an authenticator app or email codes to continue.'
                : 'Optional: add an extra layer of security to your account. When enabled, you will be asked for a code from your authenticator app or your email inbox when signing in.'}
            </p>
            <Button
              onClick={startEnrollment}
              variant="secondary"
              disabled={startingEnrollment || Boolean(removingFactorId)}
            >
              <DataPoint as="span" name="account.mfa.btn_enable">
                Enable 2FA
              </DataPoint>
            </Button>
          </>
        )}
      </div>

      <MfaRecoveryCodesDialog
        codes={recoveryCodes}
        copyState={recoveryCopyState}
        downloadState={recoveryDownloadState}
        saveError={recoverySaveError}
        onCopy={copyRecoveryCodes}
        onDownload={downloadRecoveryCodes}
        onPrint={printRecoveryCodes}
        onFinish={finishRecoveryDialog}
      />

      <EmailMfaDialog
        open={emailDialogOpen}
        email={emailStatus?.email ?? 'your account email'}
        code={emailCode}
        sent={emailSent}
        sending={emailSending}
        loading={emailVerifying}
        error={emailError}
        onClose={closeEmailDialog}
        onSend={() => void sendEmailCode()}
        onCodeChange={setEmailCode}
        onVerify={() => void verifyEmailEnrollment()}
      />

      <MfaEnrollmentDialog
        open={enrolling}
        totpUri={totpUri}
        totpSecret={totpSecret}
        showManualEntry={showManualEntry}
        copyState={copyState}
        verifyCode={verifyCode}
        verifying={verifying}
        error={enrollmentError}
        canVerify={Boolean(factorId) && verifyCode.length === 6}
        onClose={closeDialog}
        onToggleManualEntry={() => setShowManualEntry((value) => !value)}
        onCopySecret={copyTotpSecret}
        onVerifyCodeChange={setVerifyCode}
        onVerify={verifyEnrollment}
      />

      {/* Both MFA outcomes were silent: a failed code produced no announcement
          at all. `role="alert"` interrupts, `role="status"` is polite.

          This panel renders `panelError` only. The enrollment modal owns
          `enrollmentError`, because it is portalled above a full-screen overlay:
          a sentence rendered here while it is open is a sentence the volunteer
          cannot see. Two strings, two owners, and no boolean deciding between
          them — the shape that produced the original bug. */}
      {panelError && (
        <div
          id="mfa-settings-error"
          role="alert"
          className="mt-6 p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/60 rounded-2xl flex items-center gap-3 text-accent-red dark:text-rose-400"
        >
          <ShieldAlert size={18} aria-hidden="true" className="shrink-0" />
          <div>
            <p className="text-sm font-medium">{panelError}</p>
            {/*
              The advice under a removal failure is the whole point of the
              `reason` discriminant. A step-up requirement gets the one action
              that fixes it — completing the check — because nothing else can:
              a reload cannot change the assurance level. Anything else keeps
              no advice at all, because the enrollment paths set their own
              errors and a stale link from a previous removal would mislead.
            */}
            {errorReason === 'step_up_required' && (
              <p className="mt-3">
                <Link
                  href="/auth/mfa?next=/account?tab=settings"
                  className="inline-flex items-center gap-2 rounded-full bg-accent-red px-5 py-2.5 text-white text-xs font-bold uppercase tracking-wider transition-colors hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red focus-visible:ring-offset-2"
                >
                  <ShieldCheck size={14} aria-hidden="true" />
                  Complete the security check
                </Link>
              </p>
            )}
          </div>
        </div>
      )}

      {success && (
        <div
          ref={removalSuccessRef}
          tabIndex={-1}
          role="status"
          className="mt-6 p-4 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 rounded-2xl flex items-start gap-3 text-emerald-700 dark:text-emerald-400 focus-visible:outline-none"
        >
          <ShieldCheck size={18} aria-hidden="true" className="shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-medium">{success}</p>
            {autoEnroll && recoveryCodes.length === 0 && (
              <Button onClick={continueToDestination} className="mt-3" variant="secondary">
                Continue
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
