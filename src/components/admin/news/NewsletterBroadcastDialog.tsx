'use client';

import { AlertTriangle, Loader2, Mail, Send } from 'lucide-react';
import { LinkGateWarning } from '@/components/admin/editorial/LinkGateWarning';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import { NewsletterBroadcastAudienceCard } from './NewsletterBroadcastAudienceCard';
import { NewsletterBroadcastSentPanel } from './NewsletterBroadcastSentPanel';
import { useNewsletterBroadcastDialog } from './useNewsletterBroadcastDialog';

type NewsletterBroadcastDialogProps = {
  newsletter: CivicNewsletterRecord | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

/**
 * The subscriber send, and the last moment a dead link can be stopped.
 *
 * A broadcast cannot be edited after it leaves. The dialog therefore runs the
 * same internal-link check the editors use, on the saved issue body, before the
 * send action. A missing page shows the shared banner with **Send anyway**; the
 * send holds until the author fixes the link or overrides. The author can also
 * go Back, which drops the held send. The test email is checked in the editor;
 * it reaches only the signed-in admin but carries the same copy.
 *
 * `useNewsletterBroadcastDialog` owns the audience load, send state and link
 * gate; the audience card and sent panel render the two main states.
 */
export function NewsletterBroadcastDialog({
  newsletter,
  open,
  onOpenChange,
}: NewsletterBroadcastDialogProps) {
  const {
    audience,
    loadingAudience,
    sending,
    step,
    setStep,
    result,
    error,
    linkGate,
    scheduled,
    count,
    canSend,
    requestSend,
  } = useNewsletterBroadcastDialog({ open, newsletter });

  if (!newsletter) return null;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && sending) return;
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex max-h-[90vh] w-[calc(100vw-1.5rem)] max-w-lg flex-col gap-0 overflow-hidden border border-border bg-surface-card p-0 text-foreground">
        <DialogHeader className="shrink-0 border-b border-border bg-surface-muted/50 p-5 pr-16 sm:p-6 sm:pr-16">
          <div className="flex items-start gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-primary-ink dark:text-primary-on-dark">
              <Mail size={19} aria-hidden="true" />
            </div>
            <div>
              <DialogTitle className="font-display text-2xl tracking-[-0.03em]">
                Email this bulletin
              </DialogTitle>
              <DialogDescription className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
                {newsletter.title} &middot; {newsletter.date_label}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-6">
          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 border border-rose-300 bg-rose-50 p-3 text-xs leading-relaxed text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-100"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {step === 'sent' && result ? (
            <NewsletterBroadcastSentPanel result={result} count={count} />
          ) : (
            <>
              <NewsletterBroadcastAudienceCard
                audience={audience}
                loadingAudience={loadingAudience}
                count={count}
                scheduled={scheduled}
              />

              <ul className="space-y-2 text-xs leading-relaxed text-muted-foreground">
                <li className="flex gap-2">
                  <span className="mt-1 size-1.5 shrink-0 rounded-full bg-primary" />
                  Every message gets the branded broadcast shell, a link to the public issue, and a
                  one-click unsubscribe footer with a <code>List-Unsubscribe</code> header.
                </li>
                <li className="flex gap-2">
                  <span className="mt-1 size-1.5 shrink-0 rounded-full bg-primary" />
                  To see the exact email first, use <strong>Send test</strong> in the bulletin
                  editor. It goes only to your signed-in admin address.
                </li>
              </ul>

              {step === 'confirm' ? (
                <div className="border border-rose-300 bg-rose-50 p-4 text-rose-950 dark:border-rose-500/40 dark:bg-rose-950/30 dark:text-rose-100">
                  <p className="flex items-center gap-2 text-sm font-black">
                    <AlertTriangle size={16} aria-hidden="true" />
                    Send to {count.toLocaleString()} people now?
                  </p>
                  <p className="mt-2 text-xs leading-relaxed">
                    This hands the campaign to Resend and cannot be undone from this screen. Check
                    the test email and the public issue before confirming.
                  </p>
                </div>
              ) : null}
            </>
          )}
        </div>

        {linkGate.broken.length > 0 && (
          <div className="shrink-0 border-t border-border bg-surface-card px-5 py-3 sm:px-6">
            <LinkGateWarning
              links={linkGate.broken}
              intent={linkGate.intent}
              onConfirm={linkGate.confirm}
            />
          </div>
        )}

        <div className="flex shrink-0 flex-col gap-3 border-t border-border bg-surface-card px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p className="text-[11px] text-muted-foreground">
            {step === 'sent'
              ? 'Delivery progress is tracked in the campaign log.'
              : 'Test sends never reach the list.'}
          </p>
          <div className="flex items-center justify-end gap-2">
            {step === 'sent' ? (
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="min-h-10 rounded-sm bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-white transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Done
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    // Backing out cancels the send the gate is holding; closing
                    // drops the banner with the dialog.
                    linkGate.clear();
                    if (step === 'confirm') setStep('review');
                    else onOpenChange(false);
                  }}
                  disabled={sending || linkGate.checking}
                  className="min-h-10 rounded-sm border border-border px-4 py-2 text-xs font-bold text-foreground transition-colors hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
                >
                  {step === 'confirm' ? 'Back' : 'Cancel'}
                </button>
                {step === 'review' ? (
                  <button
                    type="button"
                    onClick={() => setStep('confirm')}
                    disabled={!canSend}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-sm bg-primary px-4 py-2 text-xs font-black uppercase tracking-wider text-white shadow-sm transition-colors hover:bg-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Send size={13} aria-hidden="true" />
                    Send to subscribers
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={requestSend}
                    disabled={!canSend || linkGate.checking || linkGate.pending}
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-sm bg-rose-700 px-4 py-2 text-xs font-black uppercase tracking-wider text-white shadow-sm transition-colors hover:bg-rose-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {linkGate.checking || sending ? (
                      <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                    ) : (
                      <Send size={13} aria-hidden="true" />
                    )}
                    {linkGate.checking
                      ? 'Checking links…'
                      : sending
                        ? 'Sending…'
                        : 'Confirm & send'}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
