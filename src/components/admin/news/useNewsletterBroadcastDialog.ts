'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useLinkGate } from '@/components/admin/editorial/useLinkGate';
import type { CivicNewsletterRecord } from '@/lib/actions/civic';
import {
  getCivicNewsletterAudience,
  type NewsletterBroadcastResult,
  sendCivicNewsletterBroadcast,
} from '@/lib/actions/civic-newsletter-broadcast';
import { bulletinLinkGateInput } from '@/lib/newsletter-links';
import { newsletterPublicationState } from '@/lib/newsletters';
import type {
  NewsletterBroadcastAudience,
  NewsletterBroadcastStep,
} from './newsletter-broadcast-types';

export type { NewsletterBroadcastAudience, NewsletterBroadcastStep };

export interface NewsletterBroadcastDialogState {
  audience: NewsletterBroadcastAudience | null;
  loadingAudience: boolean;
  sending: boolean;
  step: NewsletterBroadcastStep;
  setStep: (step: NewsletterBroadcastStep) => void;
  result: NewsletterBroadcastResult | null;
  error: string | null;
  linkGate: ReturnType<typeof useLinkGate>;
  scheduled: boolean;
  count: number;
  canSend: boolean;
  requestSend: () => void;
}

/**
 * The newsletter broadcast dialog's state and effects.
 *
 * It owns the one audience count, the review/confirm/sent step, the send
 * request and the shared link gate that holds a send with a dead internal
 * destination. The dialog keeps only its chrome and copy; the send is still
 * logged through the same CRM action and toast copy as before.
 */
export function useNewsletterBroadcastDialog({
  open,
  newsletter,
}: {
  open: boolean;
  newsletter: CivicNewsletterRecord | null;
}): NewsletterBroadcastDialogState {
  const [audience, setAudience] = useState<NewsletterBroadcastAudience | null>(null);
  const [loadingAudience, setLoadingAudience] = useState(false);
  const [sending, setSending] = useState(false);
  const [step, setStep] = useState<NewsletterBroadcastStep>('review');
  const [result, setResult] = useState<NewsletterBroadcastResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The broadcast prints these fields. An internal upload that was deleted
  // is as dead as a link in the body, and the email cannot be recalled. The
  // shared bulletin input keeps the dialog and server gates on the same list.
  const linkGate = useLinkGate(
    bulletinLinkGateInput({
      body: newsletter?.body,
      pdfUrl: newsletter?.pdf_url,
      archiveUrl: newsletter?.archive_url,
    })
  );

  useEffect(() => {
    // A new opening is a new decision. Drop a banner and held send from the
    // previous row before the audience count starts.
    linkGate.clear();
    if (!open || !newsletter) return;
    let cancelled = false;
    setAudience(null);
    setLoadingAudience(true);
    setStep('review');
    setResult(null);
    setError(null);
    setSending(false);

    void getCivicNewsletterAudience()
      .then((counts) => {
        if (!cancelled) setAudience(counts);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not count the audience.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingAudience(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, newsletter, linkGate.clear]);

  const scheduled = newsletter
    ? newsletterPublicationState(newsletter.published_at) === 'scheduled'
    : false;
  const count = audience?.count ?? 0;
  const canSend = !scheduled && !loadingAudience && count > 0 && !sending;

  const sendNow = async (allowBrokenLinks: boolean) => {
    if (sending || !canSend || !newsletter) return;
    setSending(true);
    setError(null);
    try {
      const res = await sendCivicNewsletterBroadcast(newsletter.slug, { allowBrokenLinks });
      if (!res.success) {
        setError(res.error ?? 'The bulletin could not be sent.');
        setStep('review');
        toast.error(res.error ?? 'The bulletin could not be sent.');
        return;
      }
      setResult(res);
      setStep('sent');
      toast.success(`Bulletin queued for ${res.recipientCount ?? count} confirmed subscribers.`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'The bulletin could not be sent.';
      setError(message);
      setStep('review');
      toast.error(message);
    } finally {
      setSending(false);
    }
  };

  /**
   * Run the shared link check first. This send is the one write that cannot be
   * corrected after it leaves, so it waits for the banner or the override.
   */
  const requestSend = () => {
    if (linkGate.busy() || linkGate.pending) return;
    void linkGate.request(
      'send',
      () => void sendNow(false),
      () => void sendNow(true)
    );
  };

  return {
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
  };
}
