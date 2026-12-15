'use client';

import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useEscapeLayer } from '@/components/ui/useEscapeLayer';

interface ConfirmActionProps {
  /** Idle button content — an icon, a label, or both. */
  children: ReactNode;
  /** Accessible name (and tooltip) for the idle button. */
  label: string;
  /** What the confirm step tells the author. Keep the consequence in it. */
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** Red confirm button for destructive actions. */
  danger?: boolean;
  disabled?: boolean;
  /** An async action in flight: the whole step disables. */
  busy?: boolean;
  idleClassName?: string;
  idleRole?: 'menuitem';
  idleTabIndex?: number;
  buttonRef?: (node: HTMLButtonElement | null) => void;
  onConfirm: () => void;
}

/**
 * A destructive action in two honest steps.
 *
 * `window.confirm()` asks a blind question — "are you sure?" about something
 * the dialog never names — and it cannot be automated, so every path behind
 * one goes untested. This renders the idle control, then replaces it with the
 * consequence and an explicit Confirm/Cancel pair. The `fieldset`/`legend`
 * grouping is what keeps Biome's a11y rule quiet without a suppression.
 */
export function ConfirmAction({
  children,
  label,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  disabled = false,
  busy = false,
  idleClassName,
  idleRole,
  idleTabIndex,
  buttonRef,
  onConfirm,
}: ConfirmActionProps) {
  const [confirming, setConfirming] = useState(false);
  const messageId = useId();
  const idleRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const fieldsetRef = useRef<HTMLFieldSetElement>(null);
  // Claim Escape before a surrounding Radix dialog closes around the confirmation.
  useEscapeLayer(confirming, fieldsetRef, () => setConfirming(false));
  // A confirm is in progress, and focus must return to the idle control once the
  // action releases it. `busy` flips a render *after* `confirming` does, so an
  // effect keyed only on `confirming` tried to focus a button that had just
  // become disabled, the browser dropped focus to `body`, and nothing ran again
  // when the action finished — leaving a keyboard user with no position at all
  // after a failed removal.
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    if (confirming) {
      confirmRef.current?.focus();
      restoreFocusRef.current = true;
    } else if (restoreFocusRef.current && !busy && !disabled) {
      restoreFocusRef.current = false;
      // Only take focus back from nowhere. If the user moved on while the
      // action was in flight, yanking focus to the control they left is worse
      // than leaving it where they put it.
      if (document.activeElement === document.body) idleRef.current?.focus();
    }
  }, [confirming, busy, disabled]);

  const setIdleRef = (node: HTMLButtonElement | null) => {
    idleRef.current = node;
    buttonRef?.(node);
  };

  if (!confirming) {
    return (
      <button
        ref={setIdleRef}
        type="button"
        role={idleRole}
        tabIndex={idleTabIndex}
        onClick={() => setConfirming(true)}
        disabled={disabled || busy}
        aria-label={label}
        title={label}
        className={idleClassName}
      >
        {children}
      </button>
    );
  }

  return (
    <fieldset
      ref={fieldsetRef}
      disabled={busy}
      className="inline-flex flex-wrap items-center gap-2"
    >
      <legend className="sr-only">{label}</legend>
      {/*
        `aria-describedby` is what carries the consequence to the control the
        focus effect just moved to. Without it a screen reader announces
        "Confirm, button" and the sentence explaining what Confirm does is
        skipped, because moving focus does not re-read the text it passed.
      */}
      <span id={messageId} className="text-xs font-medium text-muted-foreground">
        {message}
      </span>
      <button
        ref={confirmRef}
        type="button"
        aria-describedby={messageId}
        disabled={disabled || busy}
        onClick={() => {
          setConfirming(false);
          onConfirm();
        }}
        className={`rounded-lg px-2.5 py-1.5 text-xs font-bold text-white transition-colors touch-manipulation focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 cursor-pointer ${
          danger ? 'bg-accent-red hover:bg-red-700' : 'bg-primary hover:bg-primary-dark'
        }`}
      >
        {confirmLabel}
      </button>
      <button
        type="button"
        aria-describedby={messageId}
        onClick={() => setConfirming(false)}
        className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-bold text-muted-foreground transition-colors touch-manipulation hover:bg-surface-card focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-60 cursor-pointer"
      >
        {cancelLabel}
      </button>
    </fieldset>
  );
}
