'use client';

import { Check, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

type ShareStatus = 'idle' | 'copied' | 'shared' | 'error';

const FEEDBACK_MS = 3000;
const STATUS_COPY: Record<ShareStatus, string> = {
  idle: '',
  copied: 'Link copied to clipboard',
  shared: 'Shared',
  error: 'Could not share or copy the link. Copy the address bar instead.',
};

type ShareOutcome = 'shared' | 'copied' | 'cancelled';

function isAbortError(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'name' in error &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

/**
 * Use the device share sheet when it exists, otherwise copy the canonical URL.
 *
 * Browsers can expose `navigator.share` and still reject the call (for example
 * outside a supported context), so a non-cancel rejection falls back to the
 * clipboard instead of surfacing a dead-end button.
 */
async function shareOrCopy(url: string, title: string): Promise<ShareOutcome> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, url });
      return 'shared';
    } catch (error) {
      if (isAbortError(error)) return 'cancelled';
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
    await navigator.clipboard.writeText(url);
    return 'copied';
  }

  throw new Error('Sharing is not available in this browser');
}

export function ShareLinkButton({ url, title }: { url: string; title: string }) {
  const [status, setStatus] = useState<ShareStatus>('idle');
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (resetTimer.current) clearTimeout(resetTimer.current);
    };
  }, []);

  const clearReset = () => {
    if (resetTimer.current) {
      clearTimeout(resetTimer.current);
      resetTimer.current = null;
    }
  };

  const scheduleReset = () => {
    clearReset();
    resetTimer.current = setTimeout(() => {
      if (mountedRef.current) {
        setStatus('idle');
        resetTimer.current = null;
      }
    }, FEEDBACK_MS);
  };

  const handleShare = async () => {
    // Keep the button focusable while pending; a native `disabled` button
    // drops keyboard focus to <body> and loses the reader's place.
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    clearReset();
    setStatus('idle');
    try {
      const outcome = await shareOrCopy(url, title);
      if (!mountedRef.current || outcome === 'cancelled') return;
      setStatus(outcome);
      scheduleReset();
    } catch {
      if (mountedRef.current) setStatus('error');
    } finally {
      pendingRef.current = false;
      if (mountedRef.current) setPending(false);
    }
  };

  const buttonLabel =
    status === 'copied' ? 'Link copied' : status === 'shared' ? 'Shared' : 'Share';

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        data-testid="share-link-button"
        onClick={() => void handleShare()}
        aria-disabled={pending || undefined}
        aria-label={`${buttonLabel} ${title}`}
        className={`inline-flex min-h-10 items-center gap-1.5 border border-border bg-surface-card px-3 py-2 text-[11px] font-bold uppercase tracking-[0.12em] text-foreground transition-colors hover:border-primary hover:text-primary-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:hover:border-primary-bright dark:hover:text-primary-on-dark ${
          pending ? 'cursor-wait opacity-60' : ''
        }`}
      >
        {status === 'copied' || status === 'shared' ? (
          <Check size={14} aria-hidden="true" />
        ) : (
          <Share2 size={14} aria-hidden="true" />
        )}
        <span>{buttonLabel}</span>
      </button>
      <span
        role="status"
        data-testid="share-link-status"
        className={
          status === 'error' ? 'text-[10px] font-semibold leading-snug text-destructive' : 'sr-only'
        }
      >
        {STATUS_COPY[status]}
      </span>
    </div>
  );
}
