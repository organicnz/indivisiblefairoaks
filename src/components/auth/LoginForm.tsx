'use client';

import type { SupabaseClient } from '@supabase/supabase-js';
import { ArrowRight, Eye, EyeOff, Fingerprint, Loader2, Lock, Shield } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { DataPoint } from '@/components/ui/DataPoint';
import { useDataPoints } from '@/hooks/useDataPoints';
import { useEmailCooldown } from '@/hooks/useEmailCooldown';
import { type AuthAction, describeAuthFailure } from '@/lib/auth-error-message';
import { authCallbackUrl } from '@/lib/auth-origin';
import { describeLoginErrorCode } from '@/lib/login-error-copy';
import { publicEnv } from '@/lib/public-env';
import { captureRegistrationContext } from '@/lib/registration-context';
import { getSafeNextPath } from '@/lib/safe-redirect';
import { createClient } from '@/lib/supabase';
import { hasAuthHash, hasSupabaseAuthCookie } from '@/lib/supabase-auth-cookie';

const COOLDOWN_NOTICE = 'Please wait for the cooldown to finish before requesting another email.';
const COOLDOWN_RESTORED_NOTICE =
  'Email actions are paused while the site finishes its email cooldown. Please wait before requesting another email.';
const COOLDOWN_MEMORY_ONLY_NOTICE =
  'Email actions are paused for this tab. This browser could not save the pause, so reloading may re-enable the action.';
const COOLDOWN_STORAGE_UNAVAILABLE_NOTICE =
  'This browser could not read the saved email pause. If you requested an email recently, wait before trying again.';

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
  const [announcement, setAnnouncement] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const cooldown = useEmailCooldown();
  const storageWarning = cooldown.ready && !cooldown.storageAvailable && cooldown.until === 0;
  const emailDescribedBy =
    cooldown.until > 0
      ? 'login-cooldown-notice'
      : storageWarning
        ? 'login-cooldown-storage-notice'
        : undefined;

  const resetInFlight = useRef(false);
  const supabaseRef = useRef<Promise<SupabaseClient> | null>(null);
  const getSupabase = useCallback(() => {
    if (!supabaseRef.current) {
      // Static import: Turbopack's lazy dynamic-import proxy fails to activate
      // this module in development (`was not activated`), so the form showed
      // that error on submit and never sent the email. The auth SDK is needed
      // by this page anyway; the client is still created once and reused.
      supabaseRef.current = Promise.resolve()
        .then(() => createClient())
        .catch((error: unknown) => {
          // Do not cache a failed initialization; a later attempt should be
          // able to create the client again.
          supabaseRef.current = null;
          throw error;
        });
    }
    return supabaseRef.current;
  }, []);
  const otpTabRef = useRef<HTMLButtonElement>(null);
  const passwordTabRef = useRef<HTMLButtonElement>(null);

  /**
   * Switch methods from a click or a key, in one place.
   *
   * `otp` clears sign-up mode: the footer toggle turns it on, and the magic-link
   * tab has no password field, so leaving it set would render a `Sign Up` submit
   * label on a form that cannot sign anyone up.
   */
  const selectAuthMethod = (method: 'otp' | 'password') => {
    setAuthMethod(method);
    if (method === 'otp') setIsSignUp(false);
  };

  /**
   * Arrow/Home/End navigation for the sign-in method tablist.
   *
   * The tabs carry a roving tabindex (`0` for the selected one, `-1` for the
   * other), which is the WAI-ARIA tabs pattern only if the arrow keys move the
   * selection. Before this, a keyboard user could reach the selected tab, and
   * the other tab was focusable only by mouse: Tab skips a `-1` tab by design,
   * and nothing handled the keys that are supposed to bring it back. The
   * `tablist` role without its keyboard contract is worse than two buttons,
   * because it promises a pattern it does not implement.
   */
  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 'otp'
        : event.key === 'End'
          ? 'password'
          : authMethod === 'otp'
            ? 'password'
            : 'otp';
    selectAuthMethod(next);
    (next === 'otp' ? otpTabRef : passwordTabRef).current?.focus();
  };

  const reportAuthFailure = (error: unknown, action: AuthAction = 'sign-in') => {
    const failure = describeAuthFailure(error, action);
    if (failure.cooldownSeconds) {
      cooldown.start(failure.cooldownSeconds);
    }
    setMessage({ type: 'error', text: `❌ ${failure.message}` });
  };

  const announceSuccess = (text: string) => {
    const persisted = cooldown.start();
    const result = `✅ ${text}`;
    setMessage({ type: 'success', text: result });
    setAnnouncement(
      `${result} ${persisted ? COOLDOWN_RESTORED_NOTICE : COOLDOWN_MEMORY_ONLY_NOTICE}`
    );
  };

  // Check URL error parameters on mount
  useEffect(() => {
    // Allowlisted copy, never the parameter itself. See `login-error-copy.ts`:
    // a URL may choose *which* known failure to name, not what the page says.
    const copy = describeLoginErrorCode(searchParams.get('error'));
    if (copy) setMessage({ type: 'error', text: `❌ ${copy}` });
  }, [searchParams]);

  // Implicit magic links put the session in the URL fragment, which the
  // server-side callback cannot read. It forwards here with the fragment
  // intact, so create the browser client and let supabase-js consume it.
  // New links use PKCE and finish in the callback; this keeps older links and
  // admin-generated links working instead of showing a sign-in page with no
  // session.
  useEffect(() => {
    if (!hasAuthHash(window.location.hash)) return;

    const params = new URLSearchParams(window.location.hash.slice(1));
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');
    const fail = () =>
      setMessage({
        type: 'error',
        text: `❌ ${describeLoginErrorCode('Invalid_Token')}`,
      });
    if (!accessToken || !refreshToken) {
      fail();
      return;
    }

    let cancelled = false;
    void getSupabase()
      .then((supabase) =>
        supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      )
      .then(({ error }) => {
        if (cancelled) return;
        if (!error) {
          window.location.replace(targetNext || '/account');
          return;
        }
        fail();
      })
      .catch(() => {
        if (!cancelled) fail();
      });

    return () => {
      cancelled = true;
    };
  }, [getSupabase, targetNext]);

  // If already authenticated, redirect to destination. Visitors who are not
  // signed in do not load the auth SDK just to render the form; when a session
  // cookie exists, defer it until the page is interactive.
  useEffect(() => {
    // A fragment link is a new session. Do not let an old cookie redirect to
    // the previous account before setSession installs the requested one.
    if (hasAuthHash(window.location.hash) || !hasSupabaseAuthCookie()) return;

    let cancelled = false;
    let idleHandle: number | undefined;
    let timeoutHandle: number | undefined;

    const checkSession = () => {
      void getSupabase()
        .then((supabase) => supabase.auth.getSession())
        .then(({ data: { session } }) => {
          if (!cancelled && session) window.location.assign(targetNext || '/account');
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
  }, [getSupabase, targetNext]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    // The disabled button is presentation; keep direct submissions honest too.
    if (authMethod === 'otp' || isSignUp) {
      if (!cooldown.ready) return;
      if (cooldown.until > 0) {
        setMessage({ type: 'error', text: `❌ ${COOLDOWN_NOTICE}` });
        return;
      }
    }

    // Validate locally before calling the auth SDK.
    if (authMethod === 'password' && isSignUp && password.length < 8) {
      setMessage({ type: 'error', text: '❌ Password must be at least 8 characters.' });
      return;
    }

    setLoading(true);
    setMessage(null);
    // A repeated request can produce identical copy. Reset the live region
    // before the async work so the next success is a DOM mutation again.
    setAnnouncement('');

    // One helper owns the callback URL, including the wildcard-host case.
    // A page opened at 0.0.0.0 is not a usable origin, so the configured
    // public site is named instead. See `auth-origin.ts`.
    const callbackUrl = authCallbackUrl(
      window.location.origin,
      publicEnv.NEXT_PUBLIC_SITE_URL,
      targetNext
    );

    try {
      // Best-effort device + location capture before the sign-up request, so
      // the auth.users trigger's notification can say what registered and from
      // where. Never blocks or fails the sign-up (bounded to ~2s inside).
      if (authMethod === 'otp' || isSignUp) {
        await captureRegistrationContext(email);
      }

      const supabase = await getSupabase();

      if (authMethod === 'otp') {
        const { error } = await supabase.auth.signInWithOtp({
          email,
          options: {
            emailRedirectTo: callbackUrl,
          },
        });
        if (error) throw error;
        announceSuccess(
          `A secure sign-in link has been sent to ${email}. Click the button in your email to authenticate.`
        );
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
        announceSuccess('Account created! Please check your email to verify.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        // A full document navigation, not router.push + router.refresh().
        //
        // `router.refresh()` ran immediately after `router.push()`. The refresh
        // named `/account` in its `next-url`, but it kept the current
        // `/login/__PAGE__` segment tree. Next served that mismatched request
        // from its prerender cache as a 404 (`x-nextjs-prerender: 1`), on every
        // password sign-in. A document request carries the auth cookie
        // supabase-js just wrote and renders the page without that race.
        window.location.assign(targetNext || '/account');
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
    if (!cooldown.ready) return;
    if (cooldown.until > 0) {
      setMessage({ type: 'error', text: `❌ ${COOLDOWN_NOTICE}` });
      return;
    }
    resetInFlight.current = true;
    setAnnouncement('');
    setLoading(true);
    try {
      const supabase = await getSupabase();
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: authCallbackUrl(
          window.location.origin,
          publicEnv.NEXT_PUBLIC_SITE_URL,
          '/account/update-password'
        ),
      });

      if (error) {
        reportAuthFailure(error, 'reset');
      } else {
        announceSuccess('Password reset link sent to your email.');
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
              ref={otpTabRef}
              aria-selected={authMethod === 'otp'}
              aria-controls="auth-panel"
              tabIndex={authMethod === 'otp' ? 0 : -1}
              onClick={() => selectAuthMethod('otp')}
              onKeyDown={handleTabKeyDown}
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
              ref={passwordTabRef}
              aria-selected={authMethod === 'password'}
              aria-controls="auth-panel"
              tabIndex={authMethod === 'password' ? 0 : -1}
              onClick={() => selectAuthMethod('password')}
              onKeyDown={handleTabKeyDown}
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
                          disabled={loading || !cooldown.ready || cooldown.until > 0}
                          aria-describedby={emailDescribedBy}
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
                  ((authMethod === 'otp' || isSignUp) && (!cooldown.ready || cooldown.until > 0))
                }
                aria-describedby={authMethod === 'otp' || isSignUp ? emailDescribedBy : undefined}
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

            {/* The persistent, empty live region is the one announcement
                point. It is mounted before any send so a later text update is
                announced reliably, and it is not tied to the visible panels:
                when the pause expires the visible note disappears without
                re-announcing the old success. The visible success and note sit
                outside it; the note keeps its id so the affected controls can
                point at it with aria-describedby. Failures stay assertive in
                their own alert. */}
            <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
              {announcement}
            </div>
            {(message?.type === 'success' || cooldown.until > 0 || storageWarning) && (
              <div className="mt-10 space-y-4 motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-300 motion-safe:ease-out">
                {message?.type === 'success' && (
                  <div className="border border-emerald-200 bg-emerald-50 p-6 text-center text-sm font-medium leading-relaxed text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-400">
                    {message.text}
                  </div>
                )}
                {cooldown.until > 0 && (
                  <p
                    id="login-cooldown-notice"
                    className="border border-border bg-surface-muted/70 p-4 text-center text-xs font-medium leading-relaxed text-muted-foreground"
                  >
                    {cooldown.memoryOnly ? COOLDOWN_MEMORY_ONLY_NOTICE : COOLDOWN_RESTORED_NOTICE}
                  </p>
                )}
                {storageWarning && (
                  <p
                    id="login-cooldown-storage-notice"
                    className="border border-amber-200 bg-amber-50 p-4 text-center text-xs font-medium leading-relaxed text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300"
                  >
                    {COOLDOWN_STORAGE_UNAVAILABLE_NOTICE}
                  </p>
                )}
              </div>
            )}

            {message?.type === 'error' && (
              <div
                role="alert"
                className="mt-10 border border-rose-200 bg-rose-50 p-6 text-center text-sm font-medium leading-relaxed text-accent-red motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:duration-300 motion-safe:ease-out dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400"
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
