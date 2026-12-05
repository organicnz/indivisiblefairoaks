/**
 * What a failed AI screen costs the candidate.
 *
 * The dividing line is **did the screen answer?** A 400 is the screen's verdict
 * on this page: it is a decision, so the candidate is rejected on the record
 * and stays visible in the review queue. Everything else — 401, 403, 429, 5xx,
 * a timeout, a connection reset, an unreadable body — is a fault on our side of
 * the boundary. Charging those to the candidate spends a budget it cannot earn
 * back, so a provider outage quietly exhausts the whole queue: that is how the
 * 2026-12 provider-429 outage turned healthy candidates into dead rows.
 *
 * A rotation is not a retry credit. It only moves the candidate behind the
 * others (`last_attempt_at`), so the next run starts with material it has not
 * already seen. The budget is bounded by the same ceiling either way; this
 * policy decides who pays for a failure, not whether retries ever stop.
 *
 * Both intakes decide this, which is why it lives in `_shared`: the edge scan
 * passes the response status, and the Next fallback passes the same status or
 * `null` when there was no response at all.
 */
export type IceScreenFailureAction = 'reject-page' | 'rotate';

export function iceScreenFailureAction(status: number | null): IceScreenFailureAction {
  return status === 400 ? 'reject-page' : 'rotate';
}
