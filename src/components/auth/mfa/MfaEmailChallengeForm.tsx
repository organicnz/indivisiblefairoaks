'use client';

import { Mail, ShieldAlert, ShieldCheck } from 'lucide-react';
import { MfaShell } from './MfaShell';

/**
 * The email half of the step-up.
 *
 * The code is sent only after the user asks for it, so opening the page does
 * not send mail on every render. The email contains no sign-in link; it can
 * only be used inside this authenticated session.
 */
export function MfaEmailChallengeForm({
  email,
  code,
  sent,
  sending,
  loading,
  error,
  methodSwitch,
  onSend,
  onCodeChange,
  onSubmit,
}: {
  email: string;
  code: string;
  sent: boolean;
  sending: boolean;
  loading: boolean;
  error: string;
  methodSwitch?: React.ReactNode;
  onSend: () => void;
  onCodeChange: (value: string) => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  const busy = sending || loading;

  return (
    <MfaShell
      heading="Security Check"
      tone="normal"
      icon={<ShieldCheck size={32} aria-hidden="true" />}
    >
      {methodSwitch}

      <p className="text-muted-foreground mb-8 font-medium leading-relaxed">
        {sent
          ? `Enter the six-digit code we sent to ${email}.`
          : `We will send a six-digit code to ${email}. It expires in 10 minutes.`}
      </p>

      {!sent ? (
        <button
          type="button"
          onClick={onSend}
          disabled={sending}
          aria-busy={sending}
          className="w-full bg-primary dark:bg-primary-bright text-white font-bold rounded-sm py-5 hover:bg-primary-dark dark:hover:bg-primary-light transition-all uppercase tracking-[0.2em] text-sm disabled:opacity-50"
        >
          {sending ? 'Sending code...' : 'Send code to email'}
        </button>
      ) : (
        <form onSubmit={onSubmit} className="space-y-6">
          <p
            role="status"
            className="flex items-center justify-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400"
          >
            <Mail size={14} aria-hidden="true" />
            Code sent to {email}
          </p>
          <div className="text-left">
            <label
              htmlFor="email-mfa-code"
              className="block text-[10px] font-bold text-foreground uppercase tracking-widest mb-2 ml-1"
            >
              Email code
            </label>
            <input
              type="text"
              id="email-mfa-code"
              placeholder="000000"
              value={code}
              onChange={(event) => onCodeChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
              required
              autoFocus
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]*"
              maxLength={6}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'mfa-email-error' : undefined}
              className="w-full px-5 py-4 bg-surface-muted dark:bg-slate-800/80 border border-border rounded-sm focus:ring-2 focus:ring-primary dark:focus:ring-primary-bright outline-none text-center font-bold text-foreground tracking-[0.5em] text-xl"
            />
          </div>

          <button
            type="submit"
            disabled={busy || code.length < 6}
            aria-busy={loading}
            className="w-full bg-primary dark:bg-primary-bright text-white font-bold rounded-sm py-5 hover:bg-primary-dark dark:hover:bg-primary-light transition-all uppercase tracking-[0.2em] text-sm disabled:opacity-50"
          >
            {loading ? 'Verifying...' : 'Verify & Continue'}
          </button>

          <button
            type="button"
            onClick={onSend}
            disabled={busy}
            className="w-full text-xs font-bold uppercase tracking-widest text-primary dark:text-primary-on-dark underline disabled:opacity-50"
          >
            {sending ? 'Sending a new code...' : 'Send a new code'}
          </button>
        </form>
      )}

      {error && (
        <div
          id="mfa-email-error"
          role="alert"
          className="mt-8 p-4 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 rounded-sm flex items-center gap-3 text-rose-600 dark:text-rose-400 text-left"
        >
          <ShieldAlert size={18} aria-hidden="true" className="shrink-0" />
          <p className="text-xs font-bold uppercase tracking-widest break-words">{error}</p>
        </div>
      )}
    </MfaShell>
  );
}
