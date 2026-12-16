import type { LinkGate, LinkGateIntent } from '@/components/admin/editorial/useLinkGate';

export interface VisualEditGatedWrite {
  linkGate: Pick<LinkGate, 'busy' | 'clear' | 'request'>;
  resolveIntent: () => LinkGateIntent | null;
  write: () => void;
  writeWithOverride?: () => void;
}

/**
 * Run one visual-editor write through the shared link gate.
 *
 * Owns the busy guard, the order in which the write's intent is resolved, the
 * clear-and-run path for writes that do not need a check, and the
 * request-with-override path for writes that do. It does not own the intent
 * policy (`visualEditGateIntent`), the link check or banner state
 * (`useLinkGate`), the write itself, authorization, persistence, toasts or
 * rendering; callers supply those and keep their own write lifecycle.
 */
export function runVisualEditGatedWrite({
  linkGate,
  resolveIntent,
  write,
  writeWithOverride,
}: VisualEditGatedWrite): void {
  if (linkGate.busy()) return;
  const intent = resolveIntent();
  if (intent === null) {
    linkGate.clear();
    write();
    return;
  }
  void linkGate.request(intent, write, writeWithOverride);
}
