'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface ComposerInspectorGuardsOptions {
  /** Whether the panel is on screen. A closed panel handles no close request. */
  open: boolean;
  /**
   * The draft session's identity, from `useComposerDraftSession`.
   *
   * The prompt and the draft must end together: a prompt left over a fresh
   * draft would ask about edits that are no longer on screen.
   */
  sessionKey: string;
  /** Anything unapplied, design or copy. */
  dirty: boolean;
  onClose: () => void;
  onNavigateBlock?: (direction: 'previous' | 'next') => void;
  onCloseRequestCanceled?: () => void;
  closeRequest: number;
  /** Put the draft back to the state the page last agreed to. */
  discardDraft: () => void;
}

export interface ComposerInspectorGuards {
  /** True while the footer is asking whether to throw pending edits away. */
  confirmDiscard: boolean;
  /** Close through the unsaved-work guard. */
  requestClose: () => void;
  /** Step to a neighbouring block through the same guard. */
  requestNavigation: (direction: 'previous' | 'next') => void;
  /** Throw the draft away, then close or move as the prompt intended. */
  handleConfirmDiscard: () => void;
  /** Keep the draft. Reports a cancelled page request when there was one. */
  handleDismissDiscard: () => void;
}

/**
 * Leaving the composer is a decision, never a side effect.
 *
 * Close, Escape, ⌘E and block navigation all reach `requestClose` or
 * `requestNavigation`, so an unapplied draft is never thrown away by a key
 * press that looked like navigation. The page can also ask to close — a
 * revision restore or a region switch replaces the document underneath the
 * panel — and that question goes through the same guard, because the operator
 * is the only one who knows whether the draft is worth keeping.
 */
export function useComposerInspectorGuards({
  open,
  sessionKey,
  dirty,
  onClose,
  onNavigateBlock,
  onCloseRequestCanceled,
  closeRequest,
  discardDraft,
}: ComposerInspectorGuardsOptions): ComposerInspectorGuards {
  /** True while the footer is asking whether to throw pending edits away. */
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  /**
   * True while the current discard prompt came from the page. Once the page has
   * asked its question, a local Close or navigation must not replace it: the
   * answer still decides whether the staged document switch may proceed.
   */
  const pageClosePromptRef = useRef(false);

  /**
   * Where a discard prompt would take the panel if it is confirmed.
   *
   * The prompt is the same one closing uses, because the question is the same —
   * it is only the destination that differs: `null` closes the panel, and a
   * direction moves it to the neighbouring block instead.
   */
  const [pendingNavigation, setPendingNavigation] = useState<'previous' | 'next' | null>(null);

  // A new panel session or a different block starts with a clean guard state:
  // a prompt can never outlive the draft that raised it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: sessionKey is the trigger; the effect deliberately reads no value.
  useEffect(() => {
    setConfirmDiscard(false);
    setPendingNavigation(null);
  }, [sessionKey]);

  /**
   * Leaving the panel with unapplied edits asks first.
   *
   * The composer is a working surface, not a form: an operator nudges a radius,
   * tries a tone, then reaches for Escape. Silently throwing that away is the
   * one loss this panel can inflict, and it is cheap to make visible instead.
   */
  const requestCloseWithReason = useCallback(
    (reason: 'user' | 'page') => {
      // The page's question is already on screen. A local Close can only leave
      // it in place; otherwise "Back to editing" would stop reporting the
      // cancellation and the staged switch would outlive the operator's answer.
      if (reason === 'user' && pageClosePromptRef.current) {
        setConfirmDiscard(true);
        return;
      }
      if (dirty) {
        // A prompt raised by Close must not move the panel when it is confirmed.
        pageClosePromptRef.current = reason === 'page';
        setPendingNavigation(null);
        setConfirmDiscard(true);
        return;
      }
      pageClosePromptRef.current = false;
      onClose();
    },
    [dirty, onClose]
  );

  const requestClose = useCallback(() => requestCloseWithReason('user'), [requestCloseWithReason]);

  const requestPageClose = useCallback(
    () => requestCloseWithReason('page'),
    [requestCloseWithReason]
  );

  /**
   * A close requested by the page, answered by the operator's own guard.
   *
   * Content can be replaced underneath an open panel — a revision restore, a
   * region becoming the active document, an edit context arriving late. The
   * overlay knows that is about to happen and the panel knows whether the draft
   * is worth keeping, so the overlay asks through this token rather than
   * closing over the draft. Without it, a background load was a silent discard.
   */
  const handledCloseRequestRef = useRef(closeRequest);
  useEffect(() => {
    if (closeRequest === handledCloseRequestRef.current) return;
    handledCloseRequestRef.current = closeRequest;
    if (!open) return;
    requestPageClose();
  }, [closeRequest, open, requestPageClose]);

  /**
   * Step to the neighbouring block, asking first if the draft is unsaved.
   *
   * Navigation is a way of leaving the draft behind, so it goes through the
   * same question closing does. Without that, the next-block button would be a
   * one-click discard — the exact loss the close guard exists to prevent.
   */
  const requestNavigation = useCallback(
    (direction: 'previous' | 'next') => {
      if (!onNavigateBlock) return;
      // Same rule as Close: the page's pending decision owns the prompt.
      if (pageClosePromptRef.current) return;
      if (dirty) {
        setPendingNavigation(direction);
        setConfirmDiscard(true);
        return;
      }
      setPendingNavigation(null);
      onNavigateBlock(direction);
    },
    [dirty, onNavigateBlock]
  );

  const handleConfirmDiscard = useCallback(() => {
    pageClosePromptRef.current = false;
    discardDraft();
    setConfirmDiscard(false);
    const direction = pendingNavigation;
    setPendingNavigation(null);
    if (direction) onNavigateBlock?.(direction);
    else onClose();
  }, [discardDraft, onClose, onNavigateBlock, pendingNavigation]);

  const handleDismissDiscard = useCallback(() => {
    const canceledPageRequest = pageClosePromptRef.current;
    pageClosePromptRef.current = false;
    setConfirmDiscard(false);
    setPendingNavigation(null);
    if (canceledPageRequest) onCloseRequestCanceled?.();
  }, [onCloseRequestCanceled]);

  return {
    confirmDiscard,
    requestClose,
    requestNavigation,
    handleConfirmDiscard,
    handleDismissDiscard,
  };
}
