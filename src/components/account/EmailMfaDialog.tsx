'use client';

import { Loader2, Mail, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';

/**
 * Enable email codes from account settings.
 *
 * The dialog opens after the first send starts. If sending fails, the error is
 * shown here rather than behind the overlay; the same two-owners rule as the
 * authenticator dialog.
 */
export function EmailMfaDialog({
  open,
  email,
  code,
  sent,
  sending,
  loading,
  error,
  onClose,
  onSend,
  onCodeChange,
  onVerify,
}: {
  open: boolean;
  email: string;
  code: string;
  sent: boolean;
  sending: boolean;
  loading: boolean;
  error: string;
  onClose: () => void;
  onSend: () => void;
  onCodeChange: (value: string) => void;
  onVerify: () => void;
}) {
  const busy = sending || loading;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Enable email codes</DialogTitle>
          <DialogDescription>
            Use a six-digit code sent to your account inbox as a second factor.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface-muted p-4">
            <Mail size={18} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
            <div>
              <p className="text-xs font-black uppercase tracking-widest text-foreground">
                Code destination
              </p>
              <p className="mt-1 break-all text-sm font-medium text-muted-foreground">{email}</p>
              <p className="mt-2 text-[11px] font-medium leading-relaxed text-muted-foreground">
                An authenticator app is stronger. Email codes are an easier option when a phone app
                is not practical.
              </p>
            </div>
          </div>

          {!sent ? (
            <Button type="button" className="w-full" onClick={onSend} disabled={sending}>
              {sending ? (
                <>
                  <Loader2 size={16} className="mr-2 animate-spin" aria-hidden="true" />
                  Sending code
                </>
              ) : (
                'Send code to email'
              )}
            </Button>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                if (!busy && code.length === 6) onVerify();
              }}
            >
              <label
                htmlFor="email-mfa-code"
                className="block text-[10px] font-black text-foreground uppercase tracking-widest ml-1"
              >
                Verification code
              </label>
              <input
                id="email-mfa-code"
                type="text"
                placeholder="000000"
                value={code}
                onChange={(event) =>
                  onCodeChange(event.target.value.replace(/\D/g, '').slice(0, 6))
                }
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={6}
                required
                aria-busy={loading}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'email-mfa-error' : undefined}
                className="w-full px-5 py-4 bg-surface-muted border border-border rounded-2xl focus:ring-2 focus:ring-primary outline-none font-black text-foreground tracking-[0.5em] text-center text-xl"
              />
              <Button type="submit" className="w-full" disabled={busy || code.length < 6}>
                {loading ? (
                  <>
                    <Loader2 size={16} className="mr-2 animate-spin" aria-hidden="true" />
                    Verifying
                  </>
                ) : (
                  'Verify and enable'
                )}
              </Button>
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
              id="email-mfa-error"
              role="alert"
              className="flex items-start gap-3 rounded-sm border border-rose-200 bg-rose-50 p-4 text-left text-accent-red dark:border-rose-800/60 dark:bg-rose-950/40 dark:text-rose-400"
            >
              <ShieldAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
              <p className="text-xs font-medium leading-relaxed break-words">{error}</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
