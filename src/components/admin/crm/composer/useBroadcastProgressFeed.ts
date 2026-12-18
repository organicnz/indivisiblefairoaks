'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { getBroadcastProgress } from '@/lib/actions/crm';
import { BROADCAST_RECIPIENT_CEILING } from '@/lib/crm-broadcast';
import { PROGRESS_POLL_TIMEOUT_MS } from '@/lib/crm-limits';
import { createClient } from '@/lib/supabase';
import type { BroadcastProgress, CRMBroadcast } from '@/types/crm';

/**
 * Watch a broadcast until it leaves an in-flight state.
 *
 * Primary path: a Supabase Realtime subscription fires on every UPDATE to the
 * broadcast row, so progress updates land immediately rather than after a 2s
 * wait.
 *
 * Fallback: a 10s heartbeat poll via getBroadcastProgress() handles the case
 * where Realtime is unavailable (network partition, WebSocket blocked). The
 * heartbeat also drives the give-up logic — maxAttempts counts 10s intervals
 * instead of 2s ones, preserving the same total time budget.
 *
 * The give-up is visible: it used to return silently after 180 seconds, leaving
 * the row reading `sending` forever in this tab. An admin had no way to tell a
 * slow send from a stuck one, and the recovery procedure for a stuck send is in
 * the docs. Now it says so, refreshes what is known, and keeps attempts
 * proportional to the ceiling.
 */
export function useBroadcastProgressFeed(initialBroadcasts: CRMBroadcast[]) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [progress, setProgress] = useState<BroadcastProgress | null>(null);
  const resumeInFlightRef = useRef(false);

  const followProgress = async (broadcastId: string) => {
    // 10s heartbeat intervals. maxAttempts is derived from the sender's batch
    // ceiling plus slack; at the ceiling this is roughly 90 minutes, longer than
    // the 15-minute dispatch bound, so a valid send is not abandoned by the view.
    const HEARTBEAT_MS = 10_000;
    // The sender batches ten at a time, so the worst case is the full ceiling
    // plus slack for the audience query and the final status write.
    const maxAttempts = Math.ceil(BROADCAST_RECIPIENT_CEILING / 10) + 30;

    // Set up Realtime subscription for live updates.
    const supabase = createClient();
    const channel = supabase.channel(`broadcast:${broadcastId}`).on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'crm_broadcasts',
        filter: `id=eq.${broadcastId}`,
      },
      (payload) => {
        const row = payload.new as Record<string, unknown>;
        const status = row.status as BroadcastProgress['status'] | undefined;
        const sentCount = (row.sent_count as number | null) ?? 0;
        const failedCount = (row.failed_count as number | null) ?? 0;
        const recipientCount = (row.recipient_count as number | null) ?? 0;
        const sentAt = (row.sent_at as string | null) ?? null;
        const subject = (row.subject as string | null) ?? null;
        const createdAt = (row.created_at as string) ?? new Date().toISOString();

        if (!status) return;

        setProgress((prev) => ({
          id: broadcastId,
          subject: subject ?? prev?.subject ?? null,
          status,
          recipientCount,
          sentCount,
          failedCount,
          sentAt,
          createdAt,
          stillWatching: true,
        }));

        const isTerminal = status !== 'queued' && status !== 'sending';
        if (isTerminal) {
          startTransition(() => router.refresh());
          void channel.unsubscribe();
          supabase.removeChannel(channel);
        }
      }
    );

    channel.subscribe();

    // Heartbeat: poll once every 10s as a fallback for when Realtime is not
    // delivering. This also drives the give-up logic. The first poll is
    // immediate to preserve the original behavior (fast path to error reporting
    // when the first server-action call fails or times out).
    try {
      for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
        // Wait before polling (except on the first attempt — immediate first poll
        // preserves the original behavior for fast error detection).
        if (attempt > 0) {
          await new Promise<void>((resolve) => setTimeout(resolve, HEARTBEAT_MS));
        }

        // Each poll is bounded, *in the browser*. `getBroadcastProgress` is a
        // server action with no client-side timeout, and the `catch` below is
        // the only thing that could end the loop — so a request that hangs
        // rather than rejects froze the loop with no fallback. Racing a timeout
        // turns a hang into the visible failure the catch was written for.
        const current = await Promise.race([
          getBroadcastProgress(broadcastId),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), PROGRESS_POLL_TIMEOUT_MS)),
        ]);

        // `null` means the poll timed out (PROGRESS_POLL_TIMEOUT_MS). It is
        // also what a finished-and-deleted row returns, but exhaustion is
        // handled by the loop; here it means the heartbeat did not answer.
        if (current === null) {
          setProgress((prev) => (prev ? { ...prev, stillWatching: false } : prev));
          toast.error('Lost the progress feed — reload to check the campaign');
          startTransition(() => router.refresh());
          void channel.unsubscribe();
          supabase.removeChannel(channel);
          return;
        }

        // `getBroadcastProgress` reads the row and has no client-only
        // `stillWatching`; without this the first successful poll erased the
        // live state and made a healthy feed look stopped. This loop is
        // watching right now, so the poll cannot claim otherwise.
        setProgress(current ? { ...current, stillWatching: true } : current);
        if (current.status !== 'queued' && current.status !== 'sending') {
          startTransition(() => router.refresh());
          void channel.unsubscribe();
          supabase.removeChannel(channel);
          return;
        }
      }
    } catch {
      // One failed heartbeat used to end the readout permanently with the last
      // number frozen on screen. Freeze is still possible — reloading is the
      // recovery — but the author is told instead of left to read a stale
      // "Sending 120 of 5,000".
      setProgress((current) => (current ? { ...current, stillWatching: false } : current));
      toast.error('Lost the progress feed — reload to check the campaign');
      startTransition(() => router.refresh());
      void channel.unsubscribe();
      supabase.removeChannel(channel);
      return;
    }

    // Still in flight after the full time budget. Not an error — the send may
    // well be fine — but the operator needs to know this tab has stopped
    // watching, because the row they are looking at is not the row in the
    // database.
    setProgress((current) => (current ? { ...current, stillWatching: false } : current));
    startTransition(() => router.refresh());
    void channel.unsubscribe();
    supabase.removeChannel(channel);
  };

  const followProgressRef = useRef(followProgress);
  useEffect(() => {
    followProgressRef.current = followProgress;
  });

  // A campaign that is mid-send when this page loads still deserves a progress
  // readout. Progress lived in a callback reached only from the send action, so a
  // reload between "queued" and "sent" stranded the row reading `sending`
  // forever — with the only progress number sitting unused on the row itself.
  useEffect(() => {
    const inFlight = initialBroadcasts.find(
      (b) => !b.test_only && (b.status === 'queued' || b.status === 'sending')
    );
    if (!inFlight) return;

    // Seed the readout from the row we already have. Without this, a failure on
    // the very first poll leaves `progress` null, so no card renders and the
    // operator has no Resume control to fall back to.
    setProgress((current) =>
      current?.id === inFlight.id
        ? current
        : {
            id: inFlight.id,
            subject: inFlight.subject ?? null,
            status: inFlight.status as BroadcastProgress['status'],
            recipientCount: inFlight.recipient_count ?? 0,
            sentCount: inFlight.sent_count ?? 0,
            failedCount: inFlight.failed_count ?? 0,
            sentAt: inFlight.sent_at ?? null,
            createdAt: inFlight.created_at ?? new Date().toISOString(),
            stillWatching: true,
          }
    );
    void followProgressRef.current(inFlight.id);
  }, [initialBroadcasts]);

  /**
   * Reattach the progress feed without reloading the page or re-dispatching.
   *
   * `stillWatching: false` is a fact about this tab, not the campaign. A page
   * refresh restarts the whole view; this starts only a fresh read loop and
   * leaves the send, the composer and the history untouched. The optimistic
   * flag removes the control immediately, and the ref stops a double click from
   * opening two subscriptions before that render lands.
   */
  const handleResumeProgress = () => {
    if (!progress || progress.stillWatching || resumeInFlightRef.current) return;
    resumeInFlightRef.current = true;
    setProgress((current) => (current ? { ...current, stillWatching: true } : current));
    void followProgressRef.current(progress.id).finally(() => {
      resumeInFlightRef.current = false;
    });
  };

  return { progress, setProgress, followProgress, handleResumeProgress };
}
