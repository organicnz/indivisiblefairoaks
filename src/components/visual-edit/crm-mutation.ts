'use client';

import { toast } from 'sonner';

export interface CrmMutationResult {
  success: boolean;
  error?: string;
  warning?: string;
}

export interface RunCrmMutationOptions<T extends CrmMutationResult> {
  action: () => Promise<T>;
  successMessage: string | ((result: T) => string);
  fallbackError: string;
  /** State updates that originally ran before the success toast. */
  onSuccessBeforeToast?: (result: T) => void;
  /** State updates and reloads that originally ran after the success toast. */
  onSuccessAfterToast?: (result: T) => void;
  onFinally?: () => void;
}

/**
 * Run one CRM mutation and present its result.
 *
 * Owns the success/failure branch, the success toast and optional audit
 * warning, the server-error fallback, the thrown-error fallback and the
 * finally hook. It does not own the CRM action, payload construction, state
 * updates, reloads, authorization, persistence or rendering; callers supply
 * the action, copy and callbacks and keep their own state lifecycle.
 */
export async function runCrmMutation<T extends CrmMutationResult>({
  action,
  successMessage,
  fallbackError,
  onSuccessBeforeToast,
  onSuccessAfterToast,
  onFinally,
}: RunCrmMutationOptions<T>): Promise<void> {
  try {
    const result = await action();
    if (result.success) {
      onSuccessBeforeToast?.(result);
      toast.success(typeof successMessage === 'function' ? successMessage(result) : successMessage);
      if (result.warning) toast.warning(result.warning);
      onSuccessAfterToast?.(result);
    } else {
      toast.error(result.error ?? fallbackError);
    }
  } catch (err) {
    toast.error(err instanceof Error ? err.message : fallbackError);
  } finally {
    onFinally?.();
  }
}
