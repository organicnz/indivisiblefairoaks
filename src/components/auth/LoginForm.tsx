'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { ArrowRight, Eye, EyeOff, Fingerprint, Loader2, Lock, Shield } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DataPoint } from '@/components/ui/DataPoint';
import { useDataPoints } from '@/hooks/useDataPoints';
import {
  AUTH_COOLDOWN_STORAGE_KEY,
  readAuthCooldown,
  writeAuthCooldown,
} from '@/lib/auth-cooldown';
import { type AuthAction, describeAuthFailure } from '@/lib/auth-error-message';
import { EMAIL_SEND_COOLDOWN_SECONDS } from '@/lib/auth-limits';
import { getSafeNextPath } from '@/lib/safe-redirect';
import { hasSupabaseAuthCookie } from '@/lib/supabase-auth-cookie';

const COOLDOWN_NOTICE = 'Please wait for the cooldown to finish before requesting another email.';
const COOLDOWN_RESTORED_NOTICE =
  'Email actions are paused while the site finishes its email cooldown. Please wait before requesting another email.';

export function LoginForm() {
  const { dataPoints } = useDataPoints('login');
  const searchParams = useSearchParams();
  const targetNext = getSafeNextPath(searchParams.get('next'));
  const isAdminTarget = Boolean(targetNext?.startsWith('/admin'));

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authMethod, setAuthMethod] = useState<'otp' | 'password'>('otp');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSignUp, setIsSignUp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [cooldownReady, setCooldownReady] = useState(false);

  const resetInFlight = useRef(false);
  const memoryOnlyCooldown = useRef(false);
  const supabaseRef = useRef<Promise<SupabaseClient> | null>(null);
  const getSupabase = useCallback(() => {
    if (!supabaseRef.current) {
      supabaseRef.current = import('@/lib/supabase')
        .then(({ createClient }) => createClient())
        .catch((error: unknown) => {
          // Do not cache a failed chunk load; a later attempt should be able
          // to fetch and initialize the client again.
          supabaseRef.current = null;
          throw error;
        });
    }
    return supabaseRef.current;
  }, []);
  const router = useRouter();

  // Supabase owns the email cooldown; the form mirrors it. The deadline lives
  // in localStorage so a reload cannot turn a 60-second server limit into an
  // immediate retry that spends another slot of the project-wide email quota.
  const syncCooldown = useCallback(() => {
    const persisted = readAuthCooldown();
    if (memoryOnlyCooldown.current) {
      setCooldownUntil((current) => {
        // A failed write leaves the pause only in memory. Keep it until its
        // deadline, and still accept a later deadline another tab persisted.
        if (current > Date.now()) {
          return Math.max(persisted, current);
        }
        memoryOnlyCooldown.current = false;
        return persisted > Date.now() ? persisted : 0;
      });
      return;
    }
    setCooldownUntil(persisted);
  }, []);

  useEffect(() => {
    syncCooldown();
    setCooldownReady(true);
  }, [syncCooldown]);

  // A tab that was already open when another tab stored a deadline does not
  // receive the writer's state update; the storage event is how it learns.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      // `clear()` reports a null key, so it must also reconcile.
      if (event.key !== null && event.key !== AUTH_COOLDOWN_STORAGE_KEY) return;
      syncCooldown();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [syncCooldown]);

  // Re-read storage while a deadline is active. A newer deadline may have
  // landed while this tab slept, and an interval also survives a wall-clock
  // jump that would leave a one-shot timeout stranded. The state update bails
  // when the deadline is unchanged, so this does not re-render every second.
  useEffect(() => {
    if (cooldownUntil === 0) return;
    syncCooldown();
    const timer = window.setInterval(syncCooldown, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil, syncCooldown]);

  const startCooldown = (seconds: number) => {
    const until = Date.now() + seconds * 1000;
    memoryOnlyCooldown.current = !writeAuthCooldown(until);
    setCooldownUntil(until);
  };

  const reportAuthFailure = (error: unknown, action: AuthAction = 'sign-in') => {
    const failure = describeAuthFailure(error, action);
    if (failure.cooldownSeconds) {
      startCooldown(failure.cooldownSeconds);
    }
    setMessage({ type: 'error', text: `❌ ${failure.message}` });
  };

  // Check URL error parameters on mount
  useEffect(() => {
    const errorParam = searchParams.get('error');
    if (errorParam === 'Invalid_Token') {
      setMessage({
        type: 'error',
        text: '❌ Sign-in link is invalid or expired. Please request a new magic link below.',
      });
    } else if (errorParam === 'admin_required') {
      setMessage({
        type: 'error',
        text: '❌ Administrator credentials required. Please sign in with an authorized chapter administrator email.',
      });
    } else if (errorParam) {
      setMessage({
        type: 'error',
        text: `❌ ${errorParam.replace(/_/g, ' ')}`,
      });
    }
  }, [searchParams]);

  // If already authenticated, redirect to destination. Visitors who are not
  // signed in do not load the auth SDK just to render the form; when a session
  // cookie exists, defer it until the page is interactive.
  useEffect(() => {
    if (!hasSupabaseAuthCookie()) return;

    let cancelled = false;
    let idleHandle: number | undefined;
    let timeoutHandle: number | undefined;

    const checkSession = () => {
      void getSupabase()
        .then((supabase) => supabase.auth.getSession())
        .then(({ data: { session } }) => {
          if (!cancelled && session) router.push(targetNext || '/account');
        })
        .catch(() => {
          // The form still works; a failed preflight should not block sign-in.
        });
    };

    if (typeof window.requestIdleCallback === 'function') {
      idleHandle = window.requestIdleCallback(checkSession, { timeout: 2500 });
    } else {
      timeoutHandle = window.setTimeout(checkSession, 1500);
    }

    return () => {
      cancelled = true;
      if (idleHandle !== undefined) window.cancelIdleCallback(idleHandle);
      if (timeoutHandle !== undefined) window.clearTimeout(timeoutHandle);
    };
  }, [getSupabase, router, targetNext]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    // The disabled button is presentation; keep direct submissions honest too.
    if (authMethod === 'otp' || isSignUp) {
      if (!cooldownReady) return;
      if (cooldownUntil > 0) {
        setMessage({ type: 'error', text: `❌ ${COOLDOWN_NOTICE}` });
        return;
      }
    }

    // Validate locally before loading the auth SDK.
    if (authMethod === 'password' && isSignUp && password.length < 8) {
      setMessage({ type: 'error', text: '❌ Password must be at least 8 characters.' });
      return;
    }

    setLoading(true);
    setMessage(null);

    const callbackUrl = targetNext
      ? `${window.location.origin}/auth/callback?next=${encodeURIComponent(targetNext)}`
      : `${window.location.origin}/auth/callback`;

    try {
      const supabase = await getSupabase();

      if (authMethod === 'otp') {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: callbackUrl,
          },
        });
        if (error) throw error;
        setMessage({
          type: 'success',
          text: `✅ A secure sign-in link has been sent to ${email}. Click the button in your email to authenticate.`,
        });
        startCooldown(EMAIL_SEND_COOLDOWN_SECONDS);
      } else if (isSignUp) {
        // Match the reset flow's 8-char minimum for new passwords.
        // Sign-in is deliberately unchecked: existing short passwords
        // must keep working.
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: callbackUrl,
          },
        });
        if (error) throw error;
        setMessage({
          type: 'success',
          text: '✅ Account created! Please check your email to verify.',
        });
        startCooldown(EMAIL_SEND_COOLDOWN_SECONDS);
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        router.push(targetNext || '/account');
        router.refresh();
      }
    } catch (error: unknown) {
      reportAuthFailure(error, authMethod === 'otp' ? 'sign-in' : isSignUp ? 'sign-up' : 'sign-in');
    } finally {
      setLoading(false);
    }
  };

  // OAuth is currently unavailable: no provider is enabled on the hosted
  // Supabase project (every /authorize probe reports unsupported/disabled),
  // so signInWithOAuth cannot complete. To re-enable: turn on the Google
  // provider in the Supabase dashboard, verify /authorize, then restore a
  // button below calling supabase.auth.signInWithOAuth({ provider: 'google',
  // options: { redirectTo: callbackUrl } }). Until then there is deliberately
  // no third-party button — a control must do what it says.

  const handleResetPassword = async () => {
    if (resetInFlight.current) return;
    if (!email) {
      setMessage({ type: 'error', text: '❌ Please enter your email address first.' });
      return;
    }
    if (!cooldownReady) return;
    if (cooldownUntil > 0) {
      setMessage({ type: 'error', text: `❌ ${COOLDOWN_NOTICE}` });
      return;
    }
    resetInFlight.current = true;
    setLoading(true);
    try {
      const supabase = await getSupabase();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/account/update-password`,
      });

      if (error) {
        reportAuthFailure(error, 'reset');
      } else {
        setMessage({ type: 'success', text: '✅ Password reset link sent to your email.' });
        startCooldown(EMAIL_SEND_COOLDOWN_SECONDS);
      }
    } catch (error) {
      reportAuthFailure(error, 'reset');
    } finally {
      resetInFlight.current = false;
      setLoading(false);
    }
  };

  return (
    <div className="civic-page relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-4 pt-[calc(var(--header-clearance)+2rem)] pb-20 selection:bg-primary selection:text-white">
      <div
        aria-hidden="true"
        className="paper-grid pointer-events-none absolute inset-0 opacity-30 [mask-image:radial-gradient(ellipse_at_center,black,transparent_72%)]"
      />
      <div className="relative z-10 w-full max-w-xl">
        {/* Header */}
        <div className="mb-10 text-center animate-in fade-in slide-in-from-top-8 duration-300 ease-out">
          <div className="mb-8 inline-flex items-center gap-3 border border-border px-6 py-2.5">
            <Shield className="h-3.5 w-3.5 text-foreground" />
            <span className="text-[10px] font-bold uppercase tracking-[0.24em] text-foreground">
              <DataPoint
                initialData={dataPoints}
                name={isAdminTarget ? 'login.gateway.admin' : 'login.gateway.secure'}
              >
                {isAdminTarget ? 'Administrative Gateway' : 'Secure Gateway'}
              </DataPoint>
            </span>
          </div>
          <h1 className="mb-5 text-balance font-display text-6xl font-semibold leading-[0.92] tracking-[-0.05em] text-foreground md:text-7xl">
            <DataPoint
              initialData={dataPoints}
              name={isSignUp ? 'login.title.join' : 'login.title.welcome'}
            >
              {isSignUp ? 'Join' : 'Welcome'}
            </DataPoint>{' '}
            <span className="text-primary dark:text-primary-on-dark italic">
              <DataPoint
                initialData={dataPoints}
                name={isSignUp ? 'login.title.sub_join' : 'login.title.sub_back'}
              >
                {isSignUp ? 'The Crew' : 'Back'}
              </DataPoint>
            </span>
          </h1>
          <p className="text-muted-foreground font-bold uppercase tracking-[0.15em] text-[10px] max-w-sm mx-auto">
            <DataPoint
              initialData={dataPoints}
              name={
                isAdminTarget
                  ? 'login.desc.admin'
                  : isSignUp
                    ? 'login.desc.signup'
                    : 'login.desc.login'
              }
            >
              {isAdminTarget
                ? 'Authorized access for chapter administrators and organizers'
                : isSignUp
                  ? 'Join the community of grassroots organizers'
                  : 'Authorized access for returning personnel only'}
            </DataPoint>
          </p>
        </div>

        {/* Admin Gateway Notice Banner */}
        {isAdminTarget && (
          <div className="mb-8 border border-primary/30 bg-primary/5 p-4 text-center text-primary-ink">
            <div className="mb-1 flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-[0.12em]">
              <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <DataPoint initialData={dataPoints} name="login.notice.admin_title">
                Chapter Administration
              </DataPoint>
            </div>
            <p className="text-xs text-blue-800 dark:text-blue-300 font-medium">
              <DataPoint initialData={dataPoints} name="login.notice.admin_body">
                You are accessing an administrative section ({targetNext}). Please authenticate with
                your authorized chapter credentials.
              </DataPoint>
            </p>
          </div>
        )}

        <div className="civic-panel overflow-hidden animate-in fade-in zoom-in-95 duration-300 ease-out">
          {/*
            These were two plain buttons with no role and no selected state, so
            the active auth method was conveyed by background colour alone. They
            now form a tablist, matching the pattern already implemented in
            AccountTabs.tsx.
          */}
          <div role="tablist" aria-label="Sign-in method" className="flex p-3 bg-surface-muted/50">
            <button
              type="button"
              role="tab"
              id="auth-tab-otp"
              aria-selected={authMethod === 'otp'}
              aria-controls="auth-panel"
              tabIndex={authMethod === 'otp' ? 0 : -1}
              onClick={() => {
                setAuthMethod('otp');
                setIsSignUp(false);
              }}
              className={`flex min-h-11 flex-1 items-center justify-center gap-3 border py-4 text-[11px] font-bold uppercase tracking-[0.16em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
                authMethod === 'otp'
                  ? 'border-primary bg-primary text-white'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Fingerprint size={16} aria-hidden="true" />{' '}
              <DataPoint initialData={dataPoints} name="login.tab.otp">
                Magic Link
              </DataPoint>
            </button>
            <button
              type="button"
              role="tab"
              id="auth-tab-password"
              aria-selected={authMethod === 'password'}
              aria-controls="auth-panel"
              tabIndex={authMethod === 'password' ? 0 : -1}
              onClick={() => setAuthMethod('password')}
              className={`flex min-h-11 flex-1 items-center justify-center gap-3 border py-4 text-[11px] font-bold uppercase tracking-[0.16em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 ${
                authMethod === 'password'
                  ? 'border-primary bg-primary text-white'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Lock size={16} aria-hidden="true" />{' '}
              <DataPoint initialData={dataPoints} name="login.tab.password">
                Password
              </DataPoint>
            </button>
          </div>

          <div
            id="auth-panel"
            role="tabpanel"
            aria-labelledby={authMethod === 'otp' ? 'auth-tab-otp' : 'auth-tab-password'}
            className="p-8 md:p-12"
          >
            <form onSubmit={handleAuth} className="space-y-8">
              <div className="space-y-6">
                <div className="group">
                  <label
                    htmlFor="login-email"
                    className="mb-3 ml-1 block text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground transition-colors group-focus-within:text-primary"
                  >
                    <DataPoint initialData={dataPoints} name="login.form.email_label">
                      Credential Email
                    </DataPoint>
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    placeholder="YOUR@EMAIL.ORG"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    className="w-full border border-border bg-surface-muted px-5 py-4 text-sm font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:bg-surface-card focus:ring-2 focus:ring-primary/20"
                  />
                </div>

                {authMethod === 'password' && (
                  <div className="group animate-in slide-in-from-top-4 duration-500">
                    <div className="flex justify-between items-center ml-1 mb-3">
                      <label
                        htmlFor="login-password"
                        className="block text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground transition-colors group-focus-within:text-primary"
                      >
                        <DataPoint initialData={dataPoints} name="login.form.password_label">
                          Access Key
                        </DataPoint>
                      </label>
                      {!isSignUp && (
                        <button
                          type="button"
                          onClick={handleResetPassword}
                          disabled={loading || !cooldownReady || cooldownUntil > 0}
                          aria-describedby={cooldownUntil > 0 ? 'login-cooldown-notice' : undefined}
                          className="text-[10px] font-bold uppercase tracking-[0.14em] text-primary-ink transition-colors hover:text-foreground disabled:opacity-50"
                        >
                          <DataPoint initialData={dataPoints} name="login.form.forgot_btn">
                            Forgot?
                          </DataPoint>
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="login-password"
                        type={showPassword ? 'text' : 'password'}
                        placeholder="••••••••••••"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        required
                        className="w-full border border-border bg-surface-muted py-4 pl-5 pr-16 text-sm font-medium text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary focus:bg-surface-card focus:ring-2 focus:ring-primary/20"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword(!showPassword)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        className="absolute right-6 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                      >
                        {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="submit"
                disabled={
                  loading ||
                  ((authMethod === 'otp' || isSignUp) && (!cooldownReady || cooldownUntil > 0))
                }
                aria-describedby={cooldownUntil > 0 ? 'login-cooldown-notice' : undefined}
                className="group flex min-h-12 w-full items-center justify-center gap-4 border border-primary bg-primary py-4 text-[11px] font-bold uppercase tracking-[0.2em] text-white transition-colors hover:bg-primary-dark disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="animate-spin" size={20} />
                ) : (
                  <>
                    <span>
                      <DataPoint
                        initialData={dataPoints}
                        name={
                          authMethod === 'otp'
                            ? 'login.btn.otp'
                            : isSignUp
                              ? 'login.btn.signup'
                              : 'login.btn.login'
                        }
                      >
                        {authMethod === 'otp'
                          ? 'Initialize Link'
                          : isSignUp
                            ? 'Generate Account'
                            : 'Authenticate'}
                      </DataPoint>
                    </span>
                    <ArrowRight
                      size={20}
                      className="group-hover:translate-x-2 transition-transform duration-500"
                    />
                  </>
                )}
              </button>
            </form>

            {cooldownUntil > 0 && (
              <p
                id="login-cooldown-notice"
                role="note"
                className="mt-8 border border-border bg-surface-muted/70 p-4 text-center text-xs font-medium leading-relaxed text-muted-foreground"
              >
                {COOLDOWN_RESTORED_NOTICE}
              </p>
            )}

            {/* `role="alert"` for failures, `role="status"` for success: without
                one of these the sign-in result was announced to nobody. */}
            {message && (
              <div
                role={message.type === 'success' ? 'status' : 'alert'}
                className={`mt-10 border p-6 text-center text-sm font-medium leading-relaxed motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-300 motion-safe:ease-out ${
                  message.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-400'
                    : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800/60 text-accent-red dark:text-rose-400'
                }`}
              >
                {message.text}
              </div>
            )}

            {/* No third-party sign-in is offered: no OAuth provider is enabled
                server-side (see the OAuth note above). Magic link and password
                are the available methods. */}
          </div>

          {/* Footer Action */}
          <div className="bg-surface-muted/80 p-10 text-center border-t border-border/50">
            <button
              type="button"
              onClick={() => setIsSignUp(!isSignUp)}
              className="group mx-auto flex items-center justify-center gap-3 text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground transition-colors hover:text-foreground"
            >
              <DataPoint
                initialData={dataPoints}
                name={isSignUp ? 'login.footer.switch_login' : 'login.footer.switch_signup'}
              >
                {isSignUp ? 'Existing Personnel? Sign In' : 'New Recruit? Join The Crew'}
              </DataPoint>
              <ArrowRight size={14} className="group-hover:translate-x-1 transition-transform" />
            </button>
          </div>
        </div>

        {/* Security Badges — muted ink rather than a container opacity: an
            opacity on the wrapper multiplied the label down to 2.5:1 on white
            and 2.9:1 on the dark page, in both modes. */}
        <div className="mt-16 flex items-center justify-center gap-8">
          <div className="flex items-center gap-3">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
              <DataPoint initialData={dataPoints} name="login.badge.encryption">
                Encryption Active
              </DataPoint>
            </span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-2 h-2 bg-emerald-500 rounded-full animate-pulse" />
            <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-muted-foreground">
              <DataPoint initialData={dataPoints} name="login.badge.vault">
                Supabase v2 Vault
              </DataPoint>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
